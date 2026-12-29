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

	enforceDottedLines(runtime) {
		const layout = runtime?.layout;
		if (!layout || layout.name === "Menu") return;
		if (globalThis.PauseManager?.paused) return;
		if (globalThis.FinalDirector?.blocking) return;
		if (globalThis.GameOverManager?.active) return;

		const type = runtime.objects?.Box;
		const lines = runtime.objects?.DottedLine?.getAllInstances?.() || [];
		if (!type || !lines.length) return;

		const boxes = type.getAllInstances?.() || [];
		if (!boxes.length) return;

		this.checkDottedLine(boxes, lines);

		return boxes;
	},

	syncPrevious(boxes) {
		if (!boxes) return;

		for (const box of boxes) {
			const previous = this.previousPositions.get(box);
			if (!previous) continue;
			previous.x = box.x;
			previous.y = box.y;
		}
	},

	bind(runtime) {
		if (this.bound || !runtime) return;
		this.bound = true;

		const enforce = (sync) => {
			try {
				if (globalThis.RuntimeLoop?.leaving) return;
				const boxes = this.enforceDottedLines(runtime);
				if (sync) this.syncPrevious(boxes);
			} catch (error) {}
		};

		// "tick2" runs at the end of a tick, after behaviors have updated. The
		// built-in Drag & Drop behavior can move a box after the regular "tick"
		// handler has already finished, so clamping again there means a fast
		// drag cannot leave the box on the wrong side of a dotted line.
		runtime.addEventListener("tick2", () => enforce(true));

		// Drag & Drop moves the instance directly from pointermove events, which
		// can arrive between ticks. The runtime dispatch order for a DOM event is
		// the behavior's internal listener first and user script listeners after,
		// so clamping here happens right after the drag position is applied and
		// before the frame is drawn.
		runtime.addEventListener("pointermove", () => enforce(false));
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

	updateMotions(boxes, deltaTime, player) {
		for (const box of boxes) {
			const motion = this.motions.get(box);

			if (!motion) continue;

			motion.elapsed += deltaTime;

			const progress = Math.min(
				motion.elapsed / motion.duration,
				1
			);

			const smooth = progress * progress * (3 - 2 * progress);
			const fromX = box.x;
			const fromY = box.y;

			box.x = motion.startX +
				(motion.targetX - motion.startX) * smooth;

			box.y = motion.startY +
				(motion.targetY - motion.startY) * smooth;

			if (player && this.returnsHome(box) && this.stoodOn(box)) {
				const move = globalThis.PlayerManager;
				const dx = box.x - fromX;
				const dy = box.y - fromY;
				if (move?.add) {
					move.add(player, "x", dx);
					move.add(player, "y", dy);
				}
			}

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
			if (this.motions.has(box) || this.returnsHome(box)) continue;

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

	aligned(angle) {
		const turn = Math.abs(angle || 0) % (Math.PI / 2);
		const delta = Math.min(turn, Math.PI / 2 - turn);
		return delta < 0.02;
	},

	releaseDrag(box) {
		const behavior = box?.behaviors?.["Перетаскивание"] || box?.behaviors?.["DragDrop"];
		if (!behavior || !(behavior.isDragging || behavior.dragging)) return;
		try {
			if (typeof behavior.drop === "function") behavior.drop();
		} catch (error) {}
	},

	muteSolid(inst) {
		const solid = inst?.behaviors?.["Твёрдый"] || inst?.behaviors?.["Solid"];
		if (!solid || solid.isEnabled === false) return;
		try { solid.isEnabled = false; } catch (error) {}
	},

	orientedPush(box, obstacle) {
		const ba = box.angle || 0;
		const oa = obstacle.angle || 0;
		const bc = Math.cos(ba);
		const bs = Math.sin(ba);
		const oc = Math.cos(oa);
		const os = Math.sin(oa);
		const bhw = Math.abs(box.width || 0) / 2;
		const bhh = Math.abs(box.height || 0) / 2;
		const ohw = Math.abs(obstacle.width || 0) / 2;
		const ohh = Math.abs(obstacle.height || 0) / 2;
		if (bhw < 1 || bhh < 1 || ohw < 1 || ohh < 1) return null;

		const axes = [
			[bc, bs],
			[-bs, bc],
			[oc, os],
			[-os, oc]
		];
		const dx = box.x - obstacle.x;
		const dy = box.y - obstacle.y;
		let best = Infinity;
		let px = 0;
		let py = 0;

		for (let i = 0; i < axes.length; i++) {
			const nx = axes[i][0];
			const ny = axes[i][1];
			const delta = dx * nx + dy * ny;
			const reach =
				bhw * Math.abs(bc * nx + bs * ny) +
				bhh * Math.abs(-bs * nx + bc * ny) +
				ohw * Math.abs(oc * nx + os * ny) +
				ohh * Math.abs(-os * nx + oc * ny);
			const overlap = reach - Math.abs(delta);
			if (overlap <= 0) return null;
			if (overlap >= best) continue;
			best = overlap;
			const dir = delta > 0 ? 1 : delta < 0 ? -1 : 1;
			px = nx * dir * overlap;
			py = ny * dir * overlap;
		}

		return { x: px, y: py };
	},

	resolveCollision(box, obstacle, distance) {
		if (!box || !obstacle || box === obstacle || obstacle.behaviors?.["Перетаскивание"] || obstacle.behaviors?.["DragDrop"]) return false;

		const tilted = !this.aligned(box.angle) || !this.aligned(obstacle.angle);
		if (tilted) {
			this.muteSolid(obstacle);
			let moved = false;
			for (let n = 0; n < 4; n++) {
				const push = this.orientedPush(box, obstacle);
				if (!push) break;
				const len = Math.hypot(push.x, push.y) || 1;
				box.x += push.x + (push.x / len) * 3;
				box.y += push.y + (push.y / len) * 3;
				moved = true;
				if (!this.returnsHome(box)) {
					this.drop(box);
					this.enableOrDisableDragging(box, true);
				}
			}
			
			return moved;
		}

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

		if (!this.returnsHome(box)) {
			this.drop(box);
			this.enableOrDisableDragging(box, true);
		}
		return true;
	},

	checkBoxCollisions(boxes) {
		for (let i = 0; i < boxes.length; i++) {
			const box = boxes[i];
			if (!box || this.motions.has(box)) continue;
			const behavior = box.behaviors?.["Перетаскивание"] || box.behaviors?.["DragDrop"];
			if (!behavior || !(behavior.isDragging || behavior.dragging)) continue;

			for (let j = 0; j < boxes.length; j++) {
				if (i === j) continue;
				if (this.resolveCollision(box, boxes[j], 0)) break;
			}
		}
	},

	checkGroundCollisions(boxes, grounds) {
		for (const box of boxes) {
			if (this.motions.has(box) || globalThis.GravityManager?.lifted?.(box)) continue;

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

	held(box) {
		const behavior = box?.behaviors?.["Перетаскивание"] || box?.behaviors?.["DragDrop"];
		return !!(behavior && (behavior.isDragging || behavior.dragging));
	},

	dotted(box) {
		if (!box) return false;
		if (typeof box.hasTag === "function" && box.hasTag("dotted")) return true;
		if (typeof box.getAllTags === "function") {
			for (const tag of box.getAllTags()) {
				if (this.hasWord(tag, "dotted")) return true;
			}
		}
		const raw = box.tags ?? box.tag;
		if (typeof raw === "string") {
			if (this.hasWord(raw, "dotted")) return true;
		} else if (raw && typeof raw[Symbol.iterator] === "function") {
			for (const tag of raw) {
				if (this.hasWord(tag, "dotted")) return true;
			}
		}
		return false;
	},

	hasWord(value, word) {
		const text = String(value ?? "").toLowerCase();
		if (!text) return false;
		const parts = text.split(/\s+/);
		for (let i = 0; i < parts.length; i++) {
			if (parts[i] === word) return true;
		}
		return false;
	},

	red(box) {
		return String(box?.animationName || "").toLowerCase() === "square";
	},

	returnsHome(box) {
		return box?.layout?.name === "FinalLevelF2" && this.red(box);
	},

	stoodOn(box) {
		const player = globalThis.PlayerManager;
		return !!player && (player.support === box || player.lastStandingBox === box);
	},

	rideDuration(box, start) {
		const dist = Math.hypot(box.x - start.x, box.y - start.y);
		return Math.min(1.1, Math.max(0.35, dist / 900));
	},

	springBack(boxes, player) {
		const name = player?.layout?.name || boxes[0]?.layout?.name;
		if (name !== "FinalLevelF2") return;

		for (const box of boxes) {
			if (!box || box.destroyed || !this.red(box)) continue;

			if (this.motions.has(box)) continue;

			const start = this.startPositions.get(box);
			if (!start) continue;

			const away = Math.abs(box.x - start.x) > 0.5 || Math.abs(box.y - start.y) > 0.5;

			if (!away) {
				if (!this.held(box) && !this.lockedBoxes.has(box)) this.enableOrDisableDragging(box, true);
				continue;
			}

			if (this.held(box) && !this.stoodOn(box)) continue;

			this.startMotion(box, start.x, start.y, this.rideDuration(box, start));
		}
	},

	checkPlayerCollisions(boxes, player) {
		for (const box of boxes) {
			if (this.motions.has(box) || !this.held(box) || this.returnsHome(box)) continue;

			this.resolveCollision(box, player, 0.01);
		}
	},

	checkDottedLine(boxes, lines) {
		if (!lines?.length) return;

		for (const line of lines) {
			if (!line || line.destroyed) continue;

			const angle = line.angle ?? 0;
			const nx = -Math.sin(angle);
			const ny = Math.cos(angle);
			const dx = Math.cos(angle);
			const dy = Math.sin(angle);

			const halfLength = Math.abs(line.width ?? 0) / 2;
			const lineProjection = line.x * nx + line.y * ny;

			for (const box of boxes) {
				if (!box || box.destroyed || this.motions.has(box) || this.lockedBoxes.has(box)) continue;

				if (!this.dotted(box)) continue;

				const startPos = this.startPositions.get(box);
				if (!startPos) continue;

				const startProjection = startPos.x * nx + startPos.y * ny;

				// If the box started on the line there is no meaningful side to keep it on.
				if (Math.abs(startProjection - lineProjection) < 0.5) continue;

				const direction = startProjection < lineProjection ? -1 : 1;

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

				// Only enforce the line where it actually exists, so a box can
				// still be moved around the end of a shorter line.
				if (maxAlong < -halfLength || minAlong > halfLength) continue;

				// Already fully on the side where the box started: nothing to do.
				if (direction < 0 && maxProjection <= lineProjection) continue;
				if (direction > 0 && minProjection >= lineProjection) continue;

				// This is the important part: do not wait until the box overlaps
				// the line. If a fast drag jumps the box completely past the line
				// in one frame, it is still on the wrong side, so push it back to
				// the side it started on. This makes the line a hard boundary.
				const penetration = direction < 0
					? maxProjection - lineProjection
					: lineProjection - minProjection;

				const push = penetration + 1;

				box.x += nx * push * direction;
				box.y += ny * push * direction;
			}
		}
	},

	enableOrDisableDragging(box, status) {
		if (status && (this.motions.has(box) || this.lockedBoxes.has(box))) return;
		if (status && globalThis.GlassesManager?.draggable && !globalThis.GlassesManager.draggable(box)) return;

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
		this.updateMotions(boxes, deltaTime, player);
		this.checkCameraBounds(boxes, viewport);
		this.checkGroundCollisions(boxes, grounds);
		this.checkBoxCollisions(boxes);

		if (player) {
			this.checkPlayerCollisions(boxes, player);
		}

		this.checkDottedLine(boxes, lines);
		this.springBack(boxes, player);

		for (const box of boxes) {
			const previous = this.previousPositions.get(box);
			if (!previous) continue;
			previous.x = box.x;
			previous.y = box.y;
			globalThis.GlassesManager?.sync?.(box);
		}
	}
};
