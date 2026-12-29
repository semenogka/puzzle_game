globalThis.WindowManager = {
	bound: false,
	runtime: null,
	windows: [],
	layoutName: "",
	active: false,
	sign: 1,

	bind(runtime) {
		if (this.bound || !runtime) return;
		this.bound = true;
		this.runtime = runtime;
		runtime.addEventListener("afterlayoutstart", () => this.begin());
		runtime.addEventListener("tick", () => {
			if (globalThis.PauseManager?.paused) return;
			if (this.wanted() && !this.active) this.begin();
			this.step(Math.min(runtime.dt || 0, 0.05));
		});
	},

	wanted() {
		return this.runtime?.layout?.name === "Level8";
	},

	release() {
		this.windows.length = 0;
		this.active = false;
		this.layoutName = "";
		this.sign = 1;
	},

	play(inst, name) {
		try {
			if (typeof inst.setAnimation === "function") inst.setAnimation(name, "beginning");
			else inst.animationName = name;
		} catch (error) {}
		try {
			if (typeof inst.startAnimation === "function") inst.startAnimation("beginning");
		} catch (error) {}
	},

	hold(inst, name, frame) {
		try {
			if (typeof inst.stopAnimation === "function") inst.stopAnimation();
		} catch (error) {}
		try {
			if (name && typeof inst.setAnimation === "function") inst.setAnimation(name);
			else if (name) inst.animationName = name;
		} catch (error) {}
		try {
			inst.animationFrame = frame;
		} catch (error) {}
	},

	span(inst) {
		const speed = inst.animationSpeed > 0 ? inst.animationSpeed : 5;
		const count = inst.animationFrameCount > 0 ? inst.animationFrameCount : 7;
		return count / speed;
	},

	showEyes(on) {
		const pairs = globalThis.EyeManager?.pairs || [];
		for (let i = 0; i < pairs.length; i++) {
			const pair = pairs[i];
			const parts = [pair.sclera, pair.pupil];
			for (let j = 0; j < parts.length; j++) {
				const inst = parts[j];
				if (!inst || inst.destroyed) continue;
				try { inst.isVisible = on; } catch (error) {}
				try { inst.opacity = on ? 1 : 0; } catch (error) {}
			}
			if (!on || !pair.sclera || pair.sclera.destroyed) continue;
			try { pair.sclera.moveToTop(); } catch (error) {}
		}
	},

	begin() {
		if (!this.wanted()) return;
		const runtime = this.runtime;
		if (this.active && this.layoutName === runtime.layout?.name && this.windows.length) return;
		this.release();
		let list = null;
		try {
			list = runtime.objects?.window_opening_strip?.getAllInstances?.();
		} catch (error) {
			list = null;
		}
		if (!list || !list.length) return;
		const sign = globalThis.GravityManager?.playerSign === -1 ? -1 : 1;
		for (let i = 0; i < list.length; i++) {
			const inst = list[i];
			if (!inst || inst.destroyed) continue;
			try { inst.collisionsEnabled = false; } catch (error) {}
			this.hold(inst, "idle", 0);
			this.windows.push({
				inst,
				state: "closed",
				left: 0
			});
		}
		if (!this.windows.length) return;
		globalThis.EyeManager?.begin(runtime);
		this.showEyes(false);
		this.sign = sign;
		this.layoutName = runtime.layout.name;
		this.active = true;
	},

	step(dt) {
		if (!this.active) return;
		if (this.runtime?.layout?.name !== this.layoutName) {
			this.release();
			return;
		}
		const sign = globalThis.GravityManager?.playerSign === -1 ? -1 : 1;
		if (sign !== this.sign) {
			this.sign = sign;
			const opening = sign < 0;
			for (let i = 0; i < this.windows.length; i++) {
				const item = this.windows[i];
				const inst = item.inst;
				if (!inst || inst.destroyed) continue;
				this.play(inst, opening ? "open" : "Анимация 1");
				item.state = opening ? "opening" : "closing";
				item.left = this.span(inst);
				if (!opening) this.showEyes(false);
			}
		}

		let watching = false;
		for (let i = 0; i < this.windows.length; i++) {
			const item = this.windows[i];
			const inst = item.inst;
			if (!inst || inst.destroyed) continue;
			if (item.state !== "opening" && item.state !== "closing") {
				if (item.state === "open") watching = true;
				continue;
			}
			item.left -= dt;
			if (item.left > 0) continue;
			if (item.state === "opening") {
				item.state = "open";
				watching = true;
				const last = Math.max(0, (inst.animationFrameCount || 7) - 1);
				this.hold(inst, "open", last);
			} else {
				item.state = "closed";
				this.hold(inst, "idle", 0);
			}
		}

		if (!watching) {
			this.showEyes(false);
			return;
		}

		this.showEyes(true);
		const player = this.runtime.objects?.Player?.getFirstInstance?.();
		globalThis.EyeManager?.step(player);
	}
};
