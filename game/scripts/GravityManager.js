globalThis.GravityManager = {
	active: false,
	runtime: null,
	layoutName: "",
	flipPlayer: false,
	objectTag: null,
	objectGravity: 1400,
	playerSign: 1,
	sign: 1,
	player: null,
	playerPending: false,
	playerLeftSurface: false,
	playerAnim: null,
	bodies: [],
	grounds: [],
	empty: [],
	groundSet: new Set(),
	obstacles: [],
	playerSolids: [],
	solidList: [],
	boundCache: [],
	boundCount: 0,
	bodyHit: { landed: false, hitGround: false },
	awaitLanding: false,
	leftContact: false,
	flipLock: 0,
	uprighting: false,
	freezePlayer: false,
	prevFlipKey: false,
	animDuration: 0.42,
	shake: null,
	tickBound: false,
	pushBoxes: false,
	pushedBoxes: new Set(),
	liftMode: false,
	lift: null,

	easeIn(t) {
		const x = Math.min(1, Math.max(0, t));
		return x * x * x * x * x;
	},

	hasTag(inst, tag) {
		if (!inst || !tag) return false;
		if (typeof inst.hasTag === "function" && inst.hasTag(tag)) return true;
		const raw = inst.tags ?? inst.tag ?? "";
		const list = Array.isArray(raw) ? raw : String(raw).split(/\s+/);
		return list.includes(tag);
	},

	initialize(runtime, config) {
		const options = config || {};
		this.runtime = runtime;
		this.layoutName = runtime.layout.name;
		this.active = true;
		this.flipPlayer = !!options.flipPlayer;
		this.objectTag = options.objectTag || null;
		this.objectGravity = options.objectGravity || 1400;
		this.pushBoxes = !!options.pushBoxes;
		this.pushedBoxes.clear();
		this.liftMode = !!options.liftToCenter;
		this.lift = null;
		this.playerSign = 1;
		this.sign = 1;
		this.playerPending = false;
		this.playerLeftSurface = false;
		this.playerAnim = null;
		this.awaitLanding = false;
		this.leftContact = false;
		this.flipLock = 0;
		this.uprighting = false;
		this.freezePlayer = false;
		this.bodies.length = 0;
		this.grounds = this.empty;
		this.shake = null;
		this.bindFlipKey();
		this.collectObjects(runtime);
		this.ensureTick(runtime);
		this.centerView(runtime);
	},

	// How far a box can travel along X before it touches something. Only
	// obstacles with a real vertical overlap count: a box resting on the floor
	// has zero overlap with it and must not be treated as blocked by it.
	pushLimit(box, dir, obstacles) {
		const bounds = this.readBounds(box);
		let limit = Infinity;
		let blocker = null;

		for (let i = 0; i < obstacles.length; i++) {
			const obstacle = obstacles[i];
			if (!obstacle || obstacle === box || obstacle.destroyed) continue;

			const other = this.readBounds(obstacle);
			const overlapY = Math.min(bounds.bottom, other.bottom) - Math.max(bounds.top, other.top);
			if (overlapY <= 2) continue;

			// A box resting on a floor can sink a pixel into it between physics
			// steps. That shallow contact is not a horizontal wall.
			const overlapX = Math.min(bounds.right, other.right) - Math.max(bounds.left, other.left);
			if (overlapY < 10 && overlapY < overlapX) continue;

			// Only objects in front of the box can stop it. A wall behind the
			// box has a negative distance and must not zero out the whole push.
			const centerBox = (bounds.left + bounds.right) / 2;
			const centerOther = (other.left + other.right) / 2;
			if (dir > 0 ? centerOther <= centerBox : centerOther >= centerBox) continue;

			const distance = dir > 0 ? other.left - bounds.right : bounds.left - other.right;
			if (distance < limit) {
				limit = distance;
				blocker = obstacle;
			}
		}

		return { limit, blocker };
	},

	pushable(box) {
		for (let i = 0; i < this.bodies.length; i++) {
			if (this.bodies[i].inst === box) return true;
		}
		return false;
	},

	// Build the row of boxes in front of the player. If the first box rests
	// against another pushable box, both move together instead of the whole
	// push being discarded. A static obstacle (wall, gate) still limits the row.
	pushChain(box, dir, desired) {
		const chain = [box];
		const obstacles = [];
		const grounds = this.grounds || [];
		let limit = Infinity;

		for (let n = 0; n < 16; n++) {
			obstacles.length = 0;

			for (let i = 0; i < grounds.length; i++) {
				if (grounds[i]) obstacles.push(grounds[i]);
			}

			for (let i = 0; i < this.bodies.length; i++) {
				const inst = this.bodies[i].inst;
				if (inst && chain.indexOf(inst) === -1) obstacles.push(inst);
			}

			let blocker = null;
			limit = Infinity;

			for (let i = 0; i < chain.length; i++) {
				const hit = this.pushLimit(chain[i], dir, obstacles);
				if (hit.limit < limit) {
					limit = hit.limit;
					blocker = hit.blocker;
				}
			}

			if (limit >= desired) return { boxes: chain, limit: desired };
			if (!blocker || chain.indexOf(blocker) !== -1 || !this.pushable(blocker)) {
				return { boxes: chain, limit: Math.max(0, limit) };
			}

			chain.push(blocker);
		}

		return { boxes: chain, limit: Math.max(0, limit) };
	},

	shoveBoxes(player, movementX) {
		this.pushedBoxes.clear();
		if (!this.pushBoxes || !this.active || !movementX || !player) return;

		const dir = movementX > 0 ? 1 : -1;
		const travel = Math.abs(movementX);
		// The collision pass uses the very same rectangle, so the gap measured
		// here and the overlap resolved there cannot disagree frame to frame.
		const playerBox = globalThis.PlayerManager?.actorBox?.(player) || this.readBounds(player);
		let closest = null;
		let closestGap = Infinity;

		for (let i = 0; i < this.bodies.length; i++) {
			const box = this.bodies[i].inst;
			if (!box || box.destroyed) continue;

			const bounds = this.readBounds(box);
			const overlapY = Math.min(playerBox.bottom, bounds.bottom) - Math.max(playerBox.top, bounds.top);
			if (overlapY < 28) continue;

			const gap = dir > 0 ? bounds.left - playerBox.right : playerBox.left - bounds.right;
			if (gap > travel + 1 || gap < -36) continue;

			if (gap < closestGap) {
				closestGap = gap;
				closest = box;
			}
		}

		if (!closest) return;

		// Move the row exactly up to the player: the remaining gap becomes zero
		// instead of a few pixels of overlap that get resolved by stopping the
		// player. Negative gap means the player already overlaps the box, so
		// the extra distance is included as well.
		const desired = Math.max(0, travel - closestGap);
		const push = this.pushChain(closest, dir, desired);
		const shift = Math.min(push.limit, desired);
		if (shift <= 0) return;

		for (let i = 0; i < push.boxes.length; i++) {
			const box = push.boxes[i];
			box.x += dir * shift;
			this.pushedBoxes.add(box);
		}
	},

	bind(player) {
		this.player = player || null;
	},

	bindFlipKey() {
		const keys = globalThis.PlayerManager?.keys;
		this.prevFlipKey = !!(keys && (keys.has("keyq") || keys.has("q")));
	},

	release() {
		this.active = false;
		this.flipPlayer = false;
		this.playerSign = 1;
		this.sign = 1;
		this.layoutName = "";
		this.objectTag = null;
		this.player = null;
		this.playerAnim = null;
		this.bodies.length = 0;
		this.grounds = this.empty;
		this.shake = null;
		this.uprighting = false;
		this.freezePlayer = false;
		this.playerPending = false;
		this.playerLeftSurface = false;
		this.awaitLanding = false;
		this.leftContact = false;
		this.pushBoxes = false;
		this.pushedBoxes.clear();
		this.liftMode = false;
		this.lift = null;
		this.obstacles.length = 0;
		this.playerSolids.length = 0;
		this.solidList.length = 0;
		this.groundSet.clear();

		for (let i = 0; i < this.boundCount; i++) {
			if (this.boundCache[i]) this.boundCache[i].inst = null;
		}

		this.boundCount = 0;
	},

	centerView(runtime) {
		const layer = runtime.layout.getLayer(0);
		if (!layer || typeof layer.scrollTo !== "function") return;
		layer.scrollTo(runtime.layout.width / 2, runtime.layout.height / 2);
	},

	ensureTick(runtime) {
		if (this.tickBound) return;

		this.tickBound = true;

		runtime.addEventListener("tick", () => {
			if (globalThis.PauseManager?.paused) return;
			if (!this.active || !this.runtime) return;
			if (this.layoutName !== this.runtime.layout?.name) return;

			this.tickEffects(Math.min(this.runtime.dt || 0, 0.05));
		});
	},

	collectObjects(runtime) {
		this.bodies.length = 0;

		if (!this.objectTag || !runtime.objects.Box) return;

		const boxes = runtime.objects.Box.getAllInstances();

		for (const inst of boxes) {
			if (!this.hasTag(inst, this.objectTag)) continue;

			const drag = inst.behaviors?.["Перетаскивание"] || inst.behaviors?.["DragDrop"];
			if (drag) drag.isEnabled = false;

			this.bodies.push({
				inst,
				vy: 0,
				sign: this.hasTag(inst, "up") ? -1 : 1,
				onGround: false,
				pending: false,
				leftSurface: false,
				anim: null
			});
		}
	},

	getSolids() {
		const list = this.solidList;
		let count = 0;

		const bodies = this.bodies;

		for (let i = 0; i < bodies.length; i++) {
			const inst = bodies[i].inst;
			if (inst) list[count++] = inst;
		}

		list.length = count;
		return list;
	},

	playerGrounds(grounds) {
		const list = this.playerSolids;
		let count = 0;

		if (grounds) {
			for (let i = 0; i < grounds.length; i++) {
				list[count++] = grounds[i];
			}
		}

		const bodies = this.bodies;

		for (let i = 0; i < bodies.length; i++) {
			const inst = bodies[i].inst;
			if (inst) list[count++] = inst;
		}

		list.length = count;
		return list;
	},

	setGrounds(grounds) {
		this.grounds = grounds || [];
	},

	flipPressed() {
		const keys = globalThis.PlayerManager?.keys;
		if (!keys) return false;

		const down = keys.has("keyq") || keys.has("q");
		const pressed = down && !this.prevFlipKey;

		this.prevFlipKey = down;

		return pressed;
	},

	snapPlayer(upright) {
		const player = this.player;
		if (!player) return;

		try {
			player.angle = upright || this.playerSign > 0 ? 0 : Math.PI;
		} catch (error) {}
	},

	startAngleAnim(inst, slot) {
		if (!inst) return;

		const from = inst.angle || 0;

		const anim = {
			inst,
			from,
			to: from + Math.PI,
			elapsed: 0
		};

		if (slot === "player") {
			this.playerAnim = anim;
			this.snapPlayer(false);
		} else {
			slot.anim = anim;
		}
	},

	holdsDoor(player) {
		if (!this.active || !this.flipPlayer) return false;
		if (!this.runtime || this.layoutName !== this.runtime.layout?.name) return false;

		const spinning = this.playerAnim && !this.playerAnim.settleUpright;
		if (this.awaitLanding || spinning) return false;

		if (this.uprighting) return true;

		if (this.freezePlayer) {
			this.freezePlayer = false;
			return false;
		}

		if (this.playerSign !== -1) return false;

		this.beginUpright(player);
		return true;
	},

	beginUpright(player) {
		const inst = player || this.player;
		if (!inst || this.uprighting) return;

		this.player = inst;
		this.uprighting = true;
		this.freezePlayer = true;
		this.playerSign = 1;
		this.playerPending = false;
		this.awaitLanding = false;
		this.leftContact = false;
		this.flipLock = 1;

		const playerManager = globalThis.PlayerManager;

		if (playerManager) {
			playerManager.velocityX = 0;
			playerManager.velocityY = 0;
		}

		this.playerAnim = {
			inst,
			from: 0,
			to: 0,
			elapsed: 0,
			settleUpright: true
		};
		this.snapPlayer(true);

		globalThis.EffectManager?.flip(this.runtime, inst);
	},

	readBounds(inst) {
		const box = inst.getBoundingBox();

		return {
			left: box.left,
			right: box.right,
			top: box.top,
			bottom: box.bottom
		};
	},

	restingAgainst(mover, support, sign) {
		const overlapX = Math.min(mover.right, support.right) - Math.max(mover.left, support.left);

		if (overlapX <= 6) return false;

		if (sign > 0) {
			const gap = mover.bottom - support.top;
			return gap >= -6 && gap <= 12;
		}

		const gap = support.bottom - mover.top;
		return gap >= -6 && gap <= 12;
	},

	restingOnAny(inst, sign) {
		if (!inst) return false;

		const bounds = this.readBounds(inst);
		const grounds = this.grounds || [];

		for (let i = 0; i < grounds.length; i++) {
			const ground = grounds[i];
			if (!ground || ground === inst) continue;

			if (this.restingAgainst(bounds, this.readBounds(ground), sign)) return true;
		}

		const boxes = this.runtime?.objects?.Box;

		if (boxes && typeof boxes.getAllInstances === "function") {
			const list = boxes.getAllInstances();

			for (let i = 0; i < list.length; i++) {
				const box = list[i];
				if (!box || box === inst) continue;

				if (this.restingAgainst(bounds, this.readBounds(box), sign)) return true;
			}
		}

		return false;
	},

	playerTouching() {
		if (!this.player) return false;
		return this.restingOnAny(this.player, this.playerSign);
	},

	updateLanding() {
		if (!this.awaitLanding) return;

		if (this.flipPlayer && this.playerPending && this.player) {
			if (this.playerTouching()) {
				this.playerPending = false;
				this.playerLeftSurface = false;
				this.startShake(this.player.layer);
			}
		}

		let waiting = this.playerPending;

		for (let i = 0; i < this.bodies.length; i++) {
			if (this.bodies[i].pending) {
				waiting = true;
				break;
			}
		}

		this.awaitLanding = waiting;

		if (!waiting) this.leftContact = false;
	},

	lifted(inst) {
		const lift = this.lift;
		if (!lift || lift.phase === "fall" || !inst) return false;
		const items = lift.items;
		for (let i = 0; i < items.length; i++) {
			if (items[i].inst === inst) return true;
		}
		return false;
	},

	screenMid() {
		const layer = this.player?.layer || this.runtime?.layout?.getLayer?.(0);
		if (layer && typeof layer.getViewport === "function") {
			const view = layer.getViewport();
			if (view) return (view.top + view.bottom) * 0.5;
		}
		return (this.runtime?.layout?.height || 1080) * 0.5;
	},

		startLift() {
		if (this.lift) return;
		if (this.uprighting || this.freezePlayer || globalThis.GameOverManager?.active) return;
		if (!this.bodies.length) return;

		const mid = this.screenMid();
		const items = [];

		for (let i = 0; i < this.bodies.length; i++) {
			const body = this.bodies[i];
			const inst = body.inst;
			if (!inst || inst.destroyed) continue;
			body.vy = 0;
			body.onGround = false;
			items.push({
				inst,
				body,
				fromX: inst.x,
				fromY: inst.y,
				fromSign: body.sign ?? 1, // Запоминаем исходное направление гравитации (1 или -1)
				baseX: inst.x,
				baseY: mid
			});
		}

		if (!items.length) return;

		this.lift = {
			phase: "rise",
			elapsed: 0,
			rise: 0.8,
			shake: 0.42,
			items
		};

		const effects = globalThis.EffectManager;
		if (effects && this.runtime) {
			for (let i = 0; i < items.length; i++) effects.lift(this.runtime, items[i].inst);
		}
	},

	advanceLift(dt) {
		const lift = this.lift;
		if (!lift) return;

		lift.elapsed += dt;

		if (lift.phase === "rise") {
			const t = Math.min(1, lift.elapsed / lift.rise);
			const ease = t * t * (3 - 2 * t);
			const items = lift.items;
			for (let i = 0; i < items.length; i++) {
				const item = items[i];
				const inst = item.inst;
				if (!inst || inst.destroyed) continue;
				inst.x = item.fromX;
				inst.y = item.fromY + (item.baseY - item.fromY) * ease;
			}
			if (t < 1) return;
			lift.phase = "shake";
			lift.elapsed = 0;
			return;
		}

		if (lift.phase !== "shake") return;

		const t = Math.min(1, lift.elapsed / lift.shake);
		const damp = 0.35 + 0.65 * (1 - t);
		const items = lift.items;
		for (let i = 0; i < items.length; i++) {
			const item = items[i];
			const inst = item.inst;
			if (!inst || inst.destroyed) continue;
			const wave = lift.elapsed * 46 + i * 1.4;
			inst.x = item.baseX + Math.sin(wave) * 8 * damp;
			inst.y = item.baseY + Math.cos(wave * 0.8) * 5 * damp;
		}

		if (t < 1) return;

		for (let i = 0; i < items.length; i++) {
			const item = items[i];
			if (!item.inst || item.inst.destroyed) continue;
			item.inst.x = item.baseX;
			item.inst.y = item.baseY;

			// Возвращаем объекту его родную гравитацию (вниз если 1, вверх если -1)
			// Если исходно он был выше центра, толкаем вверх (-1), если ниже — вниз (1)
			const dir = item.fromY < item.baseY ? -1 : 1;
			item.body.sign = item.fromSign || dir;
			item.body.vy = 0;
			item.body.pending = false;
			item.body.onGround = false;
			item.body.leftSurface = true;
		}

		lift.phase = "fall";
		lift.elapsed = 0;
	},

	finishLift(dt) {
		const lift = this.lift;
		if (!lift || lift.phase !== "fall") return;

		lift.elapsed += dt;

		let allReturned = true;
		const items = lift.items;

		for (let i = 0; i < items.length; i++) {
			const item = items[i];
			const inst = item.inst;
			if (!inst || inst.destroyed) continue;

			// Проверяем достижение исходной точки с учетом направления (вниз или вверх)
			const goingUp = item.fromY < item.baseY;
			const reached = goingUp ? inst.y <= item.fromY : inst.y >= item.fromY;

			if (reached || lift.elapsed > 3.2) {
				inst.x = item.fromX;
				inst.y = item.fromY;
				item.body.sign = item.fromSign;
				item.body.vy = 0;
				item.body.onGround = true;
				item.body.leftSurface = false;
			} else {
				allReturned = false;
			}
		}

		if (allReturned) {
			this.lift = null;
		}
	},


	

	flip() {
		if (this.liftMode) {
			this.startLift();
			return;
		}
		if (this.uprighting || this.freezePlayer || globalThis.GameOverManager?.active) return;
		if (this.flipLock > 0 || this.awaitLanding) return;

		const hasPlayer = this.flipPlayer && this.player;
		const hasBodies = this.bodies.length > 0;

		if (!hasPlayer && !hasBodies) return;

		this.awaitLanding = true;
		this.leftContact = false;
		this.sign *= -1;
		if (hasPlayer) {
			this.playerSign *= -1;

			if (globalThis.PlayerManager) {
				globalThis.PlayerManager.velocityY = 0;
				globalThis.PlayerManager.onGround = false;
			}

			this.playerPending = true;
			this.playerLeftSurface = false;

			this.startAngleAnim(this.player, "player");
		}

		for (const body of this.bodies) {
			body.sign *= -1;
			body.vy = 0;
			body.pending = true;
			body.leftSurface = false;
			body.onGround = false;
			body.inst.y += body.sign * 4;
		}

		const effects = globalThis.EffectManager;

		if (effects && this.runtime) {
			if (hasPlayer) effects.flip(this.runtime, this.player);

			for (let i = 0; i < this.bodies.length; i++) {
				effects.lift(this.runtime, this.bodies[i].inst);
			}
		}
	},

	preUpdate(deltaTime, grounds) {
		if (!this.active) return;

		this.pushedBoxes.clear();
		if (grounds) this.grounds = grounds;

		const dt = Math.min(deltaTime || 0, 0.05);

		this.flipLock = Math.max(0, this.flipLock - dt);

		const pressed = this.flipPressed();
		if (pressed && !this.lift) this.flip();

		if (this.lift && this.lift.phase !== "fall") {
			this.advanceLift(dt);
			if (!this.lift || this.lift.phase !== "fall") return;
		}

		this.updateBodies(dt);

		if (this.lift) this.finishLift(dt);
	},

	postUpdate(player, grounds) {
		if (!this.active) return;

		if (player) this.player = player;
		if (grounds) this.grounds = grounds;

		this.updateLanding();
		this.updatePlayerImpact();
	},

	updateBodies(dt) {
		const grounds = this.grounds;
		const groundSet = this.groundSet;

		groundSet.clear();

		const obstacles = this.obstacles;
		let count = 0;

		for (let i = 0; i < grounds.length; i++) {
			const ground = grounds[i];
			obstacles[count++] = ground;
			groundSet.add(ground);
		}

		const bodies = this.bodies;

		for (let i = 0; i < bodies.length; i++) {
			const inst = bodies[i].inst;
			if (inst) obstacles[count++] = inst;
		}

		obstacles.length = count;

		for (const body of this.bodies) {
			const inst = body.inst;
			if (!inst) continue;

			body.vy += this.objectGravity * body.sign * dt;

			const maxSpeed = 1500;

			if (body.vy > maxSpeed) body.vy = maxSpeed;
			if (body.vy < -maxSpeed) body.vy = -maxSpeed;

			inst.y += body.vy * dt;

			const hit = this.resolveBody(body, obstacles, groundSet);
			const resting = hit.landed || this.restingOnAny(inst, body.sign);

			if (resting && body.vy * body.sign > 0) body.vy = 0;

			if (!resting) {
				body.onGround = false;
				body.leftSurface = true;
				continue;
			}

			body.onGround = true;

			if (body.pending) {
				body.pending = false;
				body.leftSurface = false;
				this.startShake(inst.layer);
				globalThis.EffectManager?.impact(this.runtime, inst, body.sign);
			}
		}
	},

	cacheBounds(obstacles) {
		const cache = this.boundCache;
		const count = obstacles.length;

		for (let i = 0; i < count; i++) {
			const obstacle = obstacles[i];
			let rect = cache[i];

			if (!rect) {
				rect = {
					left: 0,
					right: 0,
					top: 0,
					bottom: 0,
					inst: null
				};

				cache[i] = rect;
			}

			if (!obstacle) {
				rect.inst = null;
				continue;
			}

			const box = obstacle.getBoundingBox();

			rect.left = box.left;
			rect.right = box.right;
			rect.top = box.top;
			rect.bottom = box.bottom;
			rect.inst = obstacle;
		}

		for (let i = count; i < this.boundCount; i++) {
			if (cache[i]) cache[i].inst = null;
		}

		this.boundCount = count;

		return cache;
	},

	resolveBody(body, obstacles, groundSet) {
		const inst = body.inst;
		const hit = this.bodyHit;

		hit.landed = false;
		hit.hitGround = false;

		const cached = this.cacheBounds(obstacles);

		for (let iteration = 0; iteration < 8; iteration++) {
			const bounds = inst.getBoundingBox();

			let closest = null;
			let minOverlap = Infinity;
			let pushX = 0;
			let pushY = 0;

			for (let i = 0; i < this.boundCount; i++) {
				const obstacleBounds = cached[i];
				const obstacle = obstacleBounds.inst;

				if (!obstacle || obstacle === inst) continue;

				const overlapX1 = bounds.right - obstacleBounds.left;
				const overlapX2 = obstacleBounds.right - bounds.left;
				const overlapY1 = bounds.bottom - obstacleBounds.top;
				const overlapY2 = obstacleBounds.bottom - bounds.top;

				if (overlapX1 <= 0 || overlapX2 <= 0 || overlapY1 <= 0 || overlapY2 <= 0) continue;

				const overlapX = Math.min(overlapX1, overlapX2);
				const overlapY = Math.min(overlapY1, overlapY2);

				if (overlapX < overlapY) {
					if (overlapX < minOverlap) {
						minOverlap = overlapX;
						closest = obstacle;
						pushX = overlapX1 < overlapX2 ? -overlapX1 : overlapX2;
						pushY = 0;
					}
				} else if (overlapY < minOverlap) {
					minOverlap = overlapY;
					closest = obstacle;
					pushX = 0;
					pushY = overlapY1 < overlapY2 ? -overlapY1 : overlapY2;
				}
			}

			if (!closest) break;

			inst.x += pushX;
			inst.y += pushY;

			if (pushY !== 0 && pushY * body.sign < 0) {
				hit.landed = true;
				body.vy = 0;

				if (groundSet.has(closest)) hit.hitGround = true;
			} else if (pushY !== 0 && body.vy * body.sign < 0) {
				body.vy = 0;
			}
		}

		return hit;
	},

	restingOn(inst, grounds, sign) {
		if (!inst || !grounds) return false;

		const bounds = this.readBounds(inst);

		for (let i = 0; i < grounds.length; i++) {
			const ground = grounds[i];
			if (!ground || ground === inst) continue;

			if (this.restingAgainst(bounds, this.readBounds(ground), sign)) return true;
		}

		return false;
	},

	updatePlayerImpact() {
		if (!this.flipPlayer || !this.playerPending || !this.player) return;

		if (!this.restingOnAny(this.player, this.playerSign)) return;

		this.playerPending = false;
		this.playerLeftSurface = false;
		this.startShake(this.player.layer);
	},

	advanceAnim(anim, dt) {
		if (!anim || !anim.inst) return null;

		if (anim.inst === this.player) {
			anim.elapsed += dt;
			this.snapPlayer(!!anim.settleUpright);

			if (anim.elapsed < this.animDuration) return anim;

			if (anim.settleUpright) this.uprighting = false;

			return null;
		}

		anim.elapsed += dt;

		const t = Math.min(1, anim.elapsed / this.animDuration);

		anim.inst.angle = anim.from + (anim.to - anim.from) * this.easeIn(t);

		if (t >= 1) {
			anim.inst.angle = anim.settleUpright ? 0 : anim.to;

			if (anim.settleUpright) this.uprighting = false;

			return null;
		}

		return anim;
	},

	tickEffects(dt) {
		if (globalThis.GameOverManager?.active) return;

		this.playerAnim = this.advanceAnim(this.playerAnim, dt);

		if (this.flipPlayer && this.player && !this.playerAnim) this.snapPlayer(false);

		for (const body of this.bodies) {
			body.anim = this.advanceAnim(body.anim, dt);
		}

		this.updateShake(dt);
	},

	startShake(layer) {
		if (!layer || typeof layer.scrollX !== "number") return;

		if (!this.shake) {
			this.shake = {
				layer,
				baseX: layer.scrollX,
				baseY: layer.scrollY,
				elapsed: 0,
				duration: 0.22,
				magnitude: 8
			};

			return;
		}

		this.shake.elapsed = 0;
		this.shake.magnitude = Math.min(12, this.shake.magnitude + 3);
	},

	scrollLayer(layer, x, y) {
		if (typeof layer.scrollTo === "function") {
			layer.scrollTo(x, y);
			return;
		}

		layer.scrollX = x;
		layer.scrollY = y;
	},

	updateShake(dt) {
		if (!this.shake) return;

		const shake = this.shake;

		shake.elapsed += dt;

		const t = shake.elapsed / shake.duration;

		if (t >= 1) {
			this.scrollLayer(shake.layer, shake.baseX, shake.baseY);
			this.shake = null;
			return;
		}

		const damp = (1 - t) * (1 - t);
		const offsetX = Math.sin(shake.elapsed * 62) * shake.magnitude * damp;
		const offsetY = Math.cos(shake.elapsed * 48) * shake.magnitude * 0.65 * damp;

		this.scrollLayer(shake.layer, shake.baseX + offsetX, shake.baseY + offsetY);
	}
};