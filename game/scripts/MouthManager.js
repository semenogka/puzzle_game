globalThis.MouthManager = {
	runtime: null,
	mouths: [],
	time: 0,

	release() {
		this.runtime = null;
		this.mouths = [];
		this.time = 0;
	},

	list() {
		let items = null;
		try {
			items = this.runtime?.objects?.mouth_stage3_wide_100pct?.getAllInstances?.();
		} catch (error) {
			items = null;
		}
		if (!items) return [];
		const found = [];
		for (let i = 0; i < items.length; i++) {
			if (items[i] && !items[i].destroyed) found.push(items[i]);
		}
		return found;
	},

	lengthOf(inst) {
		const speed = inst.animationSpeed > 0 ? inst.animationSpeed : 5;
		const count = inst.animationFrameCount > 0 ? inst.animationFrameCount : 9;
		return (5 + Math.max(0, count - 1)) / speed;
	},

	rest(inst) {
		try {
			if (typeof inst.stopAnimation === "function") inst.stopAnimation();
		} catch (error) {}
		try {
			inst.animationFrame = 0;
		} catch (error) {}
	},

	play(inst) {
		try {
			if (typeof inst.setAnimation === "function") inst.setAnimation("Default", "beginning");
			else inst.animationName = "Default";
		} catch (error) {}
		try {
			if (typeof inst.startAnimation === "function") inst.startAnimation("beginning");
		} catch (error) {}
	},

	begin(runtime) {
		this.release();
		this.runtime = runtime;
		if (runtime?.layout?.name !== "Level4") return;

		const mouths = this.list();
		for (let i = 0; i < mouths.length; i++) {
			const inst = mouths[i];
			this.rest(inst);
			this.mouths.push({
				inst,
				x: inst.x,
				y: inst.y,
				width: inst.width,
				height: inst.height,
				angle: inst.angle || 0,
				wait: 0.4 + i * 0.85,
				left: 0,
				playing: false
			});
		}
	},

	step(runtime, dt) {
		if (runtime?.layout?.name !== "Level4" || !this.mouths.length) return;

		const step = dt > 0 ? Math.min(dt, 0.05) : 0;
		this.time += step;
		const t = this.time;

		for (let i = 0; i < this.mouths.length; i++) {
			const mouth = this.mouths[i];
			const inst = mouth.inst;
			if (!inst || inst.destroyed) continue;

			const phase = i * 0.9;
			const breathe = 1 + Math.sin(t * 0.9 + phase) * 0.012;
			inst.x = mouth.x + Math.sin(t * 0.7 + phase) * 4;
			inst.y = mouth.y + Math.cos(t * 0.55 + phase) * 3;
			inst.width = mouth.width * breathe;
			inst.height = mouth.height * breathe;
			inst.angle = mouth.angle + Math.sin(t * 0.4 + phase) * 0.018;

			if (mouth.playing) {
				mouth.left -= step;
				if (mouth.left > 0) continue;
				mouth.playing = false;
				mouth.wait = 2.4 + (i % 4) * 0.65;
				this.rest(inst);
				continue;
			}

			mouth.wait -= step;
			if (mouth.wait > 0) {
				this.rest(inst);
				continue;
			}

			mouth.playing = true;
			mouth.left = this.lengthOf(inst);
			this.play(inst);
		}
	}
};
