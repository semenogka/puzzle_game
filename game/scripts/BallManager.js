globalThis.BallManager = {
	runtime: null,
	ball: null,
	launcher: null,
	button: null,
	door: null,
	vx: 0,
	vy: 0,
	flying: false,
	cool: 0,
	opened: false,
	done: false,
	face: 1,
	held: null,
	aim: null,
	speed: 500,
	radius: 28,

	release() {
		this.runtime = null;
		this.ball = null;
		this.launcher = null;
		this.button = null;
		this.door = null;
		this.flying = false;
		this.cool = 0;
		this.opened = false;
		this.done = false;
		this.held = null;
		const aim = this.aim;
		this.aim = null;
		if (aim && !aim.destroyed) {
			try {
				aim.destroy();
			} catch (error) {}
		}
	},

	tags(inst) {
		const found = [];

		const add = (value) => {
			const text = String(value ?? "").toLowerCase().trim();
			if (!text) return;
			const parts = text.split(/\s+/);
			for (let i = 0; i < parts.length; i++) {
				if (parts[i] && found.indexOf(parts[i]) < 0) found.push(parts[i]);
			}
		};

		if (!inst) return found;

		try {
			if (typeof inst.getAllTags === "function") {
				for (const tag of inst.getAllTags()) add(tag);
			}
		} catch (error) {}

		try {
			const raw = inst.tags;
			if (typeof raw === "string") add(raw);
			else if (raw && typeof raw[Symbol.iterator] === "function") {
				for (const tag of raw) add(tag);
			}
		} catch (error) {}

		return found;
	},

	has(inst, tag) {
		return this.tags(inst).indexOf(tag) >= 0;
	},

	visible(inst) {
		if (!inst || inst.destroyed) return false;
		if (inst.isVisible === false) return false;
		if (typeof inst.opacity === "number" && inst.opacity < 0.2) return false;
		return true;
	},

	begin(runtime) {
		this.release();
		this.runtime = runtime;

		const dots = runtime.objects.Dot?.getAllInstances?.() || [];
		let spare = null;
		for (let i = 0; i < dots.length; i++) {
			if (this.has(dots[i], "aim")) continue;
			if (this.has(dots[i], "ball")) this.ball = dots[i];
			else if (!spare) spare = dots[i];
		}
		if (!this.ball) this.ball = spare;

		const grounds = runtime.objects.Ground?.getAllInstances?.() || [];
		for (let i = 0; i < grounds.length; i++) {
			if (this.has(grounds[i], "launcher")) this.launcher = grounds[i];
		}

		this.button = runtime.objects["ненажатая"]?.getFirstInstance?.() || null;
		this.door = runtime.objects.Door?.getFirstInstance?.() || null;

		if (this.door) {
			this.door.isVisible = false;
			this.door.opacity = 0;
		}

		this.launch();
	},

	muzzle() {
		const launcher = this.launcher;
		if (!launcher) return null;

		const angle = launcher.angle || 0;
		const cos = Math.cos(angle);
		const sin = Math.sin(angle);
		const reach = Math.max(this.radius * 0.4, (launcher.width || 0) / 2 - this.radius * 0.35);

		return {
			x: launcher.x + cos * reach,
			y: launcher.y + sin * reach,
			vx: cos * this.speed,
			vy: sin * this.speed
		};
	},

	fresh(spot) {
		const type = this.runtime?.objects?.Dot;
		const layer = this.launcher?.layer;
		if (!type || !spot) return null;

		const layerIndex = typeof layer?.index === "number" ? layer.index : 0;
		let inst = null;

		try {
			inst = type.createInstance(layerIndex, spot.x, spot.y);
		} catch (error) {
			inst = null;
		}

		if (!inst) return null;

		inst.width = this.radius * 2;
		inst.height = this.radius * 2;
		inst.isVisible = true;
		inst.opacity = 1;

		try {
			inst.tags = "ball";
		} catch (error) {}

		return inst;
	},

	launch() {
		const spot = this.muzzle();
		if (!spot) return;

		let ball = this.ball;
		if (!ball || ball.destroyed) ball = this.fresh(spot);

		if (!ball) {
			this.flying = false;
			this.cool = 0.2;
			return;
		}

		ball.x = spot.x;
		ball.y = spot.y;
		ball.width = this.radius * 2;
		ball.height = this.radius * 2;
		ball.isVisible = true;
		ball.opacity = 1;
		this.ball = ball;
		this.vx = spot.vx;
		this.vy = spot.vy;
		this.flying = true;
		this.held = null;
	},

	hide() {
		this.flying = false;
		this.held = null;
		this.cool = this.done ? 1e9 : 0.12;
		this.hideAim();

		const old = this.ball;
		this.ball = null;

		if (old && !old.destroyed) {
			try {
				old.destroy();
			} catch (error) {}
		}
	},

	contact(inst, radius) {
		if (!inst || inst.destroyed) return null;

		const rad = radius == null ? this.radius : radius;
		const angle = inst.angle || 0;
		const cos = Math.cos(angle);
		const sin = Math.sin(angle);
		const dx = this.ball.x - inst.x;
		const dy = this.ball.y - inst.y;
		const lx = dx * cos + dy * sin;
		const ly = -dx * sin + dy * cos;
		const halfW = (inst.width || 0) / 2;
		const halfH = (inst.height || 0) / 2;
		if (halfW <= 0 || halfH <= 0) return null;

		const nearX = Math.max(-halfW, Math.min(halfW, lx));
		const nearY = Math.max(-halfH, Math.min(halfH, ly));
		const ox = lx - nearX;
		const oy = ly - nearY;
		const dist2 = ox * ox + oy * oy;
		let localX;
		let localY;
		let pen;

		if (dist2 > 1e-6) {
			const dist = Math.sqrt(dist2);
			if (dist > rad) return null;
			localX = ox / dist;
			localY = oy / dist;
			pen = rad - dist;
		} else {
			const faceX = halfW - Math.abs(lx);
			const faceY = halfH - Math.abs(ly);
			if (faceX < faceY) {
				localX = lx >= 0 ? 1 : -1;
				localY = 0;
				pen = faceX + rad;
			} else {
				localX = 0;
				localY = ly >= 0 ? 1 : -1;
				pen = faceY + rad;
			}
		}

		return {
			nx: localX * cos - localY * sin,
			ny: localX * sin + localY * cos,
			pen
		};
	},

	hits(inst) {
		return !!this.contact(inst);
	},

	bounce(tramp) {
		const hit = this.contact(tramp);
		if (!hit) return false;

		const into = this.vx * hit.nx + this.vy * hit.ny;
		if (into >= 0) return false;

		this.vx = this.vx - 2 * into * hit.nx;
		this.vy = this.vy - 2 * into * hit.ny;

		const mag = Math.hypot(this.vx, this.vy) || 1;
		this.vx = (this.vx / mag) * this.speed;
		this.vy = (this.vy / mag) * this.speed;

		this.ball.x += hit.nx * (hit.pen + 0.5);
		this.ball.y += hit.ny * (hit.pen + 0.5);
		this.held = tramp;
		return true;
	},

	separated(tramp) {
		return !this.contact(tramp, this.radius + 8);
	},

	probe(px, py, inst, rad) {
		const ball = this.ball;
		if (!ball) return null;
		const x = ball.x;
		const y = ball.y;
		ball.x = px;
		ball.y = py;
		let hit = null;
		try {
			hit = this.contact(inst, rad);
		} catch (error) {
			hit = null;
		}
		ball.x = x;
		ball.y = y;
		return hit;
	},

	hideAim() {
		const aim = this.aim;
		if (!aim || aim.destroyed) return;
		aim.isVisible = false;
		aim.opacity = 0;
	},

	showAim(x, y, dirX, dirY) {
		const len = 130;
		const layer = this.ball?.layer || this.launcher?.layer;
		const layerIndex = typeof layer?.index === "number" ? layer.index : 0;
		let aim = this.aim;
		if (!aim || aim.destroyed) {
			const type = this.runtime?.objects?.Dot;
			if (!type) return;
			try {
				aim = type.createInstance(layerIndex, x, y);
			} catch (error) {
				aim = null;
			}
			if (!aim) return;
			try {
				aim.tags = "aim";
			} catch (error) {}
			this.aim = aim;
		}

		aim.x = x + dirX * len * 0.5;
		aim.y = y + dirY * len * 0.5;
		aim.width = len;
		aim.height = 6;
		aim.angle = Math.atan2(dirY, dirX);
		aim.isVisible = true;
		aim.opacity = 0.95;
		try {
			aim.colorRgb = [1, 0.93, 0.55];
		} catch (error) {}
		try {
			aim.moveToTop();
		} catch (error) {}
	},

	trace(grounds, player) {
		if (this.done || !this.flying || !this.ball) {
			this.hideAim();
			return;
		}

		const mag = Math.hypot(this.vx, this.vy);
		if (mag < 1) {
			this.hideAim();
			return;
		}

		const dirX = this.vx / mag;
		const dirY = this.vy / mag;
		let found = null;

		for (let dist = 10; dist <= 1500; dist += 8) {
			const px = this.ball.x + dirX * dist;
			const py = this.ball.y + dirY * dist;
			let trampoline = null;
			let hit = null;

			for (let i = 0; i < grounds.length; i++) {
				const ground = grounds[i];
				if (ground === this.held || !this.has(ground, "trampoline") || !this.visible(ground)) continue;
				const touch = this.probe(px, py, ground);
				if (!touch) continue;
				if (dirX * touch.nx + dirY * touch.ny >= -0.02) continue;
				trampoline = ground;
				hit = touch;
				break;
			}

			if (trampoline) {
				let bestX = px;
				let bestY = py;
				let bestHit = hit;
				for (let back = 7; back >= 1; back--) {
					const qx = this.ball.x + dirX * (dist - back);
					const qy = this.ball.y + dirY * (dist - back);
					const touch = this.probe(qx, qy, trampoline);
					if (!touch || dirX * touch.nx + dirY * touch.ny >= -0.02) continue;
					bestX = qx;
					bestY = qy;
					bestHit = touch;
					break;
				}
				found = { px: bestX, py: bestY, hit: bestHit };
				break;
			}

			let blocked = false;
			if (this.button && this.visible(this.button) && this.probe(px, py, this.button)) blocked = true;
			if (!blocked && player && this.probe(px, py, player)) blocked = true;
			if (!blocked && this.door && this.visible(this.door) && this.probe(px, py, this.door)) blocked = true;

			if (!blocked) {
				for (let i = 0; i < grounds.length; i++) {
					const ground = grounds[i];
					if (this.has(ground, "trampoline") || this.has(ground, "launcher")) continue;
					if (!this.visible(ground)) continue;
					if (this.probe(px, py, ground)) {
						blocked = true;
						break;
					}
				}
			}

			if (blocked) break;
		}

		if (!found) {
			this.hideAim();
			return;
		}

		const into = dirX * found.hit.nx + dirY * found.hit.ny;
		let outX = dirX - 2 * into * found.hit.nx;
		let outY = dirY - 2 * into * found.hit.ny;
		const outMag = Math.hypot(outX, outY) || 1;
		outX /= outMag;
		outY /= outMag;
		this.showAim(found.px + outX * 10, found.py + outY * 10, outX, outY);
	},

	openDoor(player) {
		const door = this.door;
		if (!door || !player || this.opened) return;

		const speed = globalThis.PlayerManager?.velocityX || 0;
		if (speed < -40) this.face = -1;
		else if (speed > 40) this.face = 1;

		door.x = player.x + this.face * 150;
		door.y = player.y - 58;
		door.isVisible = true;
		door.opacity = 1;
		this.opened = true;
	},

	step(runtime, player, dt) {
		if (runtime?.layout?.name !== "Level20") return;

		const stepDt = dt > 0 ? Math.min(dt, 0.05) : 0;
		if (stepDt <= 0) return;

		if (!this.flying || !this.ball || this.ball.destroyed) {
			this.flying = false;
			this.hideAim();
			if (this.done) return;
			this.cool -= stepDt;
			if (this.cool <= 0) this.launch();
			return;
		}

		const grounds = runtime.objects.Ground?.getAllInstances?.() || [];
		const travel = Math.hypot(this.vx, this.vy) * stepDt;
		const steps = Math.max(1, Math.ceil(travel / 6));
		const sub = stepDt / steps;

		for (let s = 0; s < steps; s++) {
			if (!this.flying || !this.ball) return;

			this.ball.x += this.vx * sub;
			this.ball.y += this.vy * sub;

			if (this.held && this.separated(this.held)) this.held = null;

			let bounced = false;
			for (let i = 0; i < grounds.length; i++) {
				const ground = grounds[i];
				if (!this.has(ground, "trampoline") || !this.visible(ground)) continue;
				if (ground === this.held) continue;
				if (this.bounce(ground)) {
					bounced = true;
					break;
				}
			}
			if (bounced) continue;

			if (this.button && this.visible(this.button) && this.hits(this.button)) {
				this.done = true;
				this.openDoor(player);
				this.hide();
				return;
			}

			for (let i = 0; i < grounds.length; i++) {
				const ground = grounds[i];
				if (this.has(ground, "trampoline") || this.has(ground, "launcher")) continue;
				if (!this.visible(ground)) continue;
				if (this.hits(ground)) {
					this.hide();
					return;
				}
			}

			if (player && this.hits(player)) {
				this.hide();
				return;
			}

			if (this.door && this.visible(this.door) && this.hits(this.door)) {
				this.hide();
				return;
			}

			const x = this.ball.x;
			const y = this.ball.y;
			if (x < -120 || x > 2100 || y < -160 || y > 1300) {
				this.hide();
				return;
			}
		}

		this.trace(grounds, player);
	}
};
