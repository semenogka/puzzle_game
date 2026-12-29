globalThis.EyeManager = {
	runtime: null,
	pairs: [],
	level: "",
	time: 0,

	release() {
		this.runtime = null;
		this.pairs = [];
		this.level = "";
		this.time = 0;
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

	begin(runtime) {
		this.release();
		this.runtime = runtime;

		const pupils = [];
		const sclerae = [];
		const objects = runtime.objects || {};

		const take = (name, into) => {
			let list = null;
			try {
				list = objects[name]?.getAllInstances?.();
			} catch (error) {
				list = null;
			}
			if (!list) return;
			for (let i = 0; i < list.length; i++) {
				if (list[i] && !list[i].destroyed) into.push(list[i]);
			}
		};

		take("eye_pupil", pupils);
		take("eye_sclera_no_pupil", sclerae);

		if (!pupils.length || !sclerae.length) {
			for (const key in objects) {
				let list = null;
				try {
					list = objects[key]?.getAllInstances?.();
				} catch (error) {
					list = null;
				}
				if (!list) continue;
				for (let i = 0; i < list.length; i++) {
					const inst = list[i];
					if (!inst || inst.destroyed) continue;
					if (this.has(inst, "eye_pupil") && pupils.indexOf(inst) < 0) pupils.push(inst);
					else if (this.has(inst, "eye_sclera_no_pupil") && sclerae.indexOf(inst) < 0) sclerae.push(inst);
				}
			}
		}

		const used = [];
		for (let i = 0; i < pupils.length; i++) {
			const pupil = pupils[i];
			let sclera = null;
			let best = Infinity;

			for (let j = 0; j < sclerae.length; j++) {
				if (used.indexOf(sclerae[j]) >= 0) continue;
				const dx = pupil.x - sclerae[j].x;
				const dy = pupil.y - sclerae[j].y;
				const dist = dx * dx + dy * dy;
				if (dist < best) {
					best = dist;
					sclera = sclerae[j];
				}
			}

			if (!sclera) continue;
			used.push(sclera);
			this.quiet(pupil);
			this.quiet(sclera);
			this.pairs.push({ pupil, sclera });
		}

		this.level = runtime?.layout?.name || "";
		if (this.level !== "Level5") return;

		this.pairs.sort((a, b) => (a.sclera.y - b.sclera.y) || (a.sclera.x - b.sclera.x));
		for (let i = 0; i < this.pairs.length; i++) {
			const sclera = this.pairs[i].sclera;
			this.pairs[i].home = {
				x: sclera.x,
				y: sclera.y,
				angle: sclera.angle || 0
			};
			this.pairs[i].watch = i % 2 === 0 ? "player" : "box";
		}
	},

	quiet(inst) {
		if (!inst) return;
		try {
			inst.collisionsEnabled = false;
		} catch (error) {}
	},

	sway(pair, index) {
		const sclera = pair.sclera;
		const home = pair.home;
		if (!sclera || sclera.destroyed || !home) return;

		const phase = index * 0.85;
		const t = this.time;
		sclera.x = home.x + Math.sin(t * 0.65 + phase) * 3.5;
		sclera.y = home.y + Math.cos(t * 0.5 + phase) * 2.5;
		sclera.angle = home.angle + Math.sin(t * 0.4 + phase) * 0.014;
	},

	look(pair, target) {
		const pupil = pair.pupil;
		const sclera = pair.sclera;
		if (!pupil || pupil.destroyed || !sclera || sclera.destroyed || !target || target.destroyed) return;

		const angle = sclera.angle || 0;
		const cos = Math.cos(angle);
		const sin = Math.sin(angle);
		const dx = target.x - sclera.x;
		const dy = target.y - sclera.y;
		const lx = dx * cos + dy * sin;
		const ly = -dx * sin + dy * cos;

		const roomX = Math.max(0, Math.abs(sclera.width || 0) / 2 - Math.abs(pupil.width || 0) / 2);
		const roomY = Math.max(0, Math.abs(sclera.height || 0) / 2 - Math.abs(pupil.height || 0) / 2);
		const maxX = Math.max(8, Math.min(roomX, Math.abs(sclera.width || 0) * 0.08));
		const maxY = Math.max(6, Math.min(roomY, Math.abs(sclera.height || 0) * 0.055));
		const ex = lx / maxX;
		const ey = ly / maxY;
		const elen = Math.hypot(ex, ey) || 1;
		const amount = Math.min(1, elen);
		const localX = (ex / elen) * amount * maxX * 0.82;
		const localY = (ey / elen) * amount * maxY * 0.82;

		pupil.x = sclera.x + localX * cos - localY * sin;
		pupil.y = sclera.y + localX * sin + localY * cos;
		pupil.angle = angle;

		if (this.level === "Level5") return;

		try {
			pupil.moveToTop();
		} catch (error) {}
	},

	step(player, box) {
		if (this.level === "Level5") {
			const dt = this.runtime?.dt;
			this.time += dt > 0 ? Math.min(dt, 0.05) : 0;
		}

		for (let i = 0; i < this.pairs.length; i++) {
			const pair = this.pairs[i];
			if (pair.home) this.sway(pair, i);

			let target = player;
			if (pair.watch === "box" && box && !box.destroyed) target = box;
			this.look(pair, target);
		}
	}
};
