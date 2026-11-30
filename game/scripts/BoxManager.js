globalThis.BoxManager = {
	startPositions: new Map(),
	previousPositions: new Map(),
	motions: new Map(),
	lockedBoxes: new Map(),

	pushDistance: 20,
	pushDuration: 0.18,
	returnDuration: 0.4,
	
	jumpLockDuration: 1,

	reset() {
		this.startPositions.clear();
		this.previousPositions.clear();
		this.motions.clear();
		this.lockedBoxes.clear();
		this.dragHeld = null;
	},

	register(boxes) {
		for (const box of boxes) {
			if (!this.startPositions.has(box)) {
				this.startPositions.set(box, {
					x: box.x,
					y: box.y
				});
			}
			if (!this.previousPositions.has(box)) {
				this.previousPositions.set(box, {
					x: box.x,
					y: box.y
				});
			}
		}
	},

	drop(box) {
		 this.enableOrDisableDragging(box, false)
	},

	startMotion(box, targetX, targetY, duration) {
		if (this.motions.has(box)) return;

		this.drop(box);

		this.motions.set(box, {
			startX: box.x,
			startY: box.y,
			targetX,
			targetY,
			elapsed: 0,
			duration
		});
	},

	updateMotions(boxes, deltaTime) {
		for (const box of boxes) {
			const motion = this.motions.get(box);

			if (!motion) continue;

			motion.elapsed += deltaTime;

			const progress = Math.min(
				motion.elapsed / motion.duration,
				1
			);

			const smooth = progress * progress * (3 - 2 * progress);

			box.x = motion.startX +
				(motion.targetX - motion.startX) * smooth;

			box.y = motion.startY +
				(motion.targetY - motion.startY) * smooth;

			if (progress >= 1) {
				box.x = motion.targetX;
				box.y = motion.targetY;

				this.motions.delete(box);

				this.enableOrDisableDragging(box, true)
			}
		}
	},

	checkCameraBounds(boxes, viewport) {
		for (const box of boxes) {
			if (this.motions.has(box)) continue;

			const startPosition = this.startPositions.get(box);
			if (!startPosition) continue;

			const bounds = box.getBoundingBox();

			const outside =
				bounds.right < viewport.left ||
				bounds.left > viewport.right ||
				bounds.bottom < viewport.top ||
				bounds.top > viewport.bottom;

			if (outside) {
				this.startMotion(
					box,
					startPosition.x,
					startPosition.y,
					this.returnDuration
				);
			}
		}
	},

	resolveCollision(box, obstacle, distance) {
		const boxBounds = box.getBoundingBox();
		const obstacleBounds = obstacle.getBoundingBox();

		const overlapX =
			Math.min(boxBounds.right, obstacleBounds.right) -
			Math.max(boxBounds.left, obstacleBounds.left);

		const overlapY =
			Math.min(boxBounds.bottom, obstacleBounds.bottom) -
			Math.max(boxBounds.top, obstacleBounds.top);

		if (overlapX <= 0 || overlapY <= 0) return false;

		let targetX = box.x;
		let targetY = box.y;

		if (overlapX < overlapY) {
			const direction = box.x < obstacle.x ? -1 : 1;
			targetX += direction * (overlapX);
		} else {
			const direction = box.y < obstacle.y ? -1 : 1;
			targetY += direction * (overlapY);
		}
		box.x = targetX;
		box.y = targetY;
		this.startMotion(box, targetX, targetY, this.pushDuration);

		return true;
	},

	checkGroundCollisions(boxes, grounds) {
		for (const box of boxes) {
			if (this.motions.has(box)) continue;

			const prev = this.previousPositions.get(box);
			if (!prev) continue;

			const dx = box.x - prev.x;
			const dy = box.y - prev.y;
			const dist = Math.sqrt(dx * dx + dy * dy);

			const maxStep = 10; 
			if (dist > maxStep) {
				const steps = Math.ceil(dist / maxStep);
				const startX = prev.x;
				const startY = prev.y;
				let collided = false;

				for (let i = 1; i <= steps; i++) {
					const ratio = i / steps;
					box.x = startX + dx * ratio;
					box.y = startY + dy * ratio;

					for (const ground of grounds) {
						if (this.resolveCollision(box, ground, this.pushDistance)) {
							collided = true;
							break;
						}
					}
					if (collided) break;
				}
			} else {
				for (const ground of grounds) {
					if (this.resolveCollision(box, ground, this.pushDistance)) {
						break;
					}
				}
			}
		}
	},

	checkPlayerCollisions(boxes, player) {
		for (const box of boxes) {
			if (this.motions.has(box)) continue;

			this.resolveCollision(box, player, 0.01);
		}
	},

	checkDottedLine(boxes, lines) {
		for (const line of lines) {
			if (!line) continue;

			const angle = line.angle ?? 0;
			const nx = -Math.sin(angle);
			const ny = Math.cos(angle);
			const dx = Math.cos(angle);
			const dy = Math.sin(angle);

			const halfLength = line.width / 2;
			const lineProjection = line.x * nx + line.y * ny;

			for (const box of boxes) {
				if (this.motions.has(box) || this.lockedBoxes.has(box)) continue;

				const hasDottedTag =
					box.tags?.includes('dotted') ||
					box.tag === 'dotted' ||
					box.hasTag?.('dotted');

				if (!hasDottedTag) continue;

				const startPos = this.startPositions.get(box);
				const prevPos = this.previousPositions.get(box);

				if (!startPos || !prevPos) continue;

				const dxMove = box.x - prevPos.x;
				const dyMove = box.y - prevPos.y;
				const distance = Math.hypot(dxMove, dyMove);
				const steps = Math.max(1, Math.ceil(distance / 10));

				const originalX = box.x;
				const originalY = box.y;

				for (let i = 1; i <= steps; i++) {
					const ratio = i / steps;

					box.x = prevPos.x + dxMove * ratio;
					box.y = prevPos.y + dyMove * ratio;

					const bounds = box.getBoundingBox();

					const corners = [
						[bounds.left, bounds.top],
						[bounds.right, bounds.top],
						[bounds.left, bounds.bottom],
						[bounds.right, bounds.bottom]
					];

					let minAlong = Infinity;
					let maxAlong = -Infinity;
					let minProjection = Infinity;
					let maxProjection = -Infinity;

					for (const [x, y] of corners) {
						const along = (x - line.x) * dx + (y - line.y) * dy;
						const projection = x * nx + y * ny;

						minAlong = Math.min(minAlong, along);
						maxAlong = Math.max(maxAlong, along);
						minProjection = Math.min(minProjection, projection);
						maxProjection = Math.max(maxProjection, projection);
					}

					const insideLine =
						maxAlong >= -halfLength &&
						minAlong <= halfLength;

					const crossedLine =
						minProjection <= lineProjection &&
						maxProjection >= lineProjection;

					if (!insideLine || !crossedLine) continue;

					const centerProjection = startPos.x * nx + startPos.y * ny;
					const direction = centerProjection < lineProjection ? -1 : 1;

					const offset = direction < 0
						? maxProjection - lineProjection
						: lineProjection - minProjection;

					box.x += nx * (offset + 1) * direction;
					box.y += ny * (offset + 1) * direction;

					break;
				}

				if (box.x !== originalX || box.y !== originalY) {
					this.enableOrDisableDragging(box, true);
				}
			}
		}
	},

	enableOrDisableDragging(box, status) {
		if (status && (this.motions.has(box) || this.lockedBoxes.has(box))) return;

		const behavior = box.behaviors["Перетаскивание"];

		if (behavior) {
			behavior.isEnabled = status;			
		}
	},

	lockAfterJump(box, duration) {
		if (!box) return;
		const lockTime = duration || this.jumpLockDuration;
		this.lockedBoxes.set(box, lockTime);
		
		const behavior = box.behaviors["Перетаскивание"];
		if (behavior) {
			behavior.isEnabled = false;
		}
	},

	updateLockedBoxes(deltaTime) {
		for (const [box, time] of this.lockedBoxes) {
			const newTime = time - deltaTime;

			if (newTime <= 0) {
				this.lockedBoxes.delete(box);
				
				if (!this.motions.has(box)) {
					this.enableOrDisableDragging(box, true);
				}
			} else {
				this.lockedBoxes.set(box, newTime);
			}
		}
	},

	holdDrag(runtime) {
		if (this.dragHeld) return;
		const type = runtime?.objects?.Box;
		if (!type || typeof type.getAllInstances !== "function") return;
		const held = new Map();
		const boxes = type.getAllInstances();
		for (let i = 0; i < boxes.length; i++) {
			const box = boxes[i];
			const behavior = box?.behaviors?.["Перетаскивание"] || box?.behaviors?.["DragDrop"];
			if (!behavior) continue;
			try {
				if (behavior.isDragging && typeof behavior.drop === "function") behavior.drop();
			} catch (error) {}
			held.set(box, behavior.isEnabled !== false && behavior.enabled !== false);
			behavior.isEnabled = false;
			behavior.enabled = false;
		}
		this.dragHeld = held;
	},

	releaseDrag() {
		const held = this.dragHeld;
		if (!held) return;
		this.dragHeld = null;
		for (const [box, enabled] of held) {
			if (!box || box.destroyed || box.isDestroyed) continue;
			const behavior = box.behaviors?.["Перетаскивание"] || box.behaviors?.["DragDrop"];
			if (!behavior) continue;
			behavior.isEnabled = enabled;
			behavior.enabled = enabled;
		}
	},

	dropAll(runtime) {
		const boxes = new Set(this.startPositions.keys());

		if (runtime?.objects.Box) {
			for (const box of runtime.objects.Box.getAllInstances()) {
				boxes.add(box);
			}
		}

		for (const box of boxes) {
			if (!box || box.destroyed) continue;

			const behavior =
				box.behaviors?.["Перетаскивание"] ||
				box.behaviors?.["DragDrop"];

			if (!behavior) continue;

			if (behavior.isDragging) {
				behavior.drop();
			}
		}

		this.motions.clear();
		this.lockedBoxes.clear();
	},
	update(boxes, grounds, player, lines, deltaTime) {
		if (globalThis.GameOverManager?.active) return;
		const viewport = player.layer.getViewport();
		this.register(boxes);
		this.updateLockedBoxes(deltaTime);
		this.updateMotions(boxes, deltaTime);
		this.checkCameraBounds(boxes, viewport);
		this.checkDottedLine(boxes, lines);
		this.checkGroundCollisions(boxes, grounds);

		if (player) {
			this.checkPlayerCollisions(boxes, player);
		}

		for (const box of boxes) {
			const previous = this.previousPositions.get(box);
			if (!previous) continue;
			previous.x = box.x;
			previous.y = box.y;
		}
	}
};
