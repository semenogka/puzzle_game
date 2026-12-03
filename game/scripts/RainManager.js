globalThis.RainManager = {
	bound: false,
	runtime: null,
	active: false,
	layoutName: "",
	drops: [],
	count: 28,
	sign: 1,
	prevQ: false,

	bind(runtime) {
		if (this.bound || !runtime) return;
		this.bound = true;
		this.runtime = runtime;
		runtime.addEventListener("afterlayoutstart", () => this.begin());
		runtime.addEventListener("tick", () => {
			if (globalThis.PauseManager?.paused) return;
			if (this.wanted() && !this.active) this.begin();
			this.watchKey();
			this.step(Math.min(runtime.dt || 0, 0.05));
		});
	},

	levelNumber() {
		const name = this.runtime?.layout?.name || "";
		if (name.length < 6 || name.slice(0, 5) !== "Level") return 0;
		const level = Number(name.slice(5));
		return level > 0 ? level : 0;
	},

	wanted() {
		const level = this.levelNumber();
		return level >= 8 && level <= 15;
	},

	release() {
		const drops = this.drops;
		for (let i = 0; i < drops.length; i++) {
			const inst = drops[i].inst;
			if (!inst) continue;
			try {
				inst.destroy();
			} catch (error) {}
			drops[i].inst = null;
		}
		drops.length = 0;
		this.active = false;
		this.layoutName = "";
		this.sign = 1;
		this.prevQ = false;
	},

	view() {
		const layer = this.runtime?.layout?.getLayer?.(0);
		if (!layer || typeof layer.getViewport !== "function") return null;
		let box = null;
		try {
			box = layer.getViewport();
		} catch (error) {
			return null;
		}
		if (!box) return null;
		const left = box.left;
		const top = box.top;
		const right = box.right;
		const bottom = box.bottom;
		if (right - left < 8 || bottom - top < 8) return null;
		return { layer, left, top, right, bottom };
	},

	begin() {
		if (!this.wanted()) return;
		const runtime = this.runtime;
		if (this.active && this.drops.length && this.layoutName === runtime.layout?.name) return;
		this.release();
		const type = runtime?.objects?.Dot;
		const found = this.view();
		if (!type || !found) return;
		const layerIndex = typeof found.layer.index === "number" ? found.layer.index : 0;
		const width = found.right - found.left;
		const height = found.bottom - found.top;
		const drops = this.drops;

		for (let i = 0; i < this.count; i++) {
			let inst = null;
			try {
				inst = type.createInstance(layerIndex, found.left, found.top);
			} catch (error) {
				continue;
			}
			if (!inst) continue;
			try { inst.width = 4 + Math.random() * 2; } catch (error) {}
			try { inst.height = 18 + Math.random() * 16; } catch (error) {}
			try { inst.opacity = 0.62 + Math.random() * 0.28; } catch (error) {}
			try { inst.colorRgb = [0.86, 0.87, 0.9]; } catch (error) {}
			try { inst.moveToBottom(); } catch (error) {}
			drops.push({
				inst,
				x: Math.random() * width,
				y: Math.random() * height,
				speed: 520 + Math.random() * 380
			});
		}

		if (!drops.length) return;
		let backs = null;
		try {
			backs = runtime.objects?.Backdrop?.getAllInstances?.();
		} catch (error) {
			backs = null;
		}
		if (backs) {
			for (let i = 0; i < backs.length; i++) {
				try { backs[i].moveToBottom(); } catch (error) {}
			}
		}
		this.layoutName = runtime.layout.name;
		this.sign = 1;
		const keys = globalThis.PlayerManager?.keys;
		this.prevQ = !!(keys && (keys.has("keyq") || keys.has("q")));
		this.active = true;
		this.step(0);
	},

	watchKey() {
		if (!this.active) return;
		const keys = globalThis.PlayerManager?.keys;
		if (!keys) return;
		const down = keys.has("keyq") || keys.has("q");
		if (down && !this.prevQ) this.sign = -this.sign;
		this.prevQ = down;
	},

	step(dt) {
		if (!this.active) return;
		const drops = this.drops;
		if (!drops.length || this.runtime?.layout?.name !== this.layoutName) {
			this.release();
			return;
		}
		const found = this.view();
		if (!found) return;
		const left = found.left;
		const top = found.top;
		const width = found.right - left;
		const height = found.bottom - top;
		const span = height + 48;
		const sign = this.sign;
		const move = sign * dt;

		for (let i = drops.length - 1; i >= 0; i--) {
			const drop = drops[i];
			const inst = drop.inst;
			if (!inst || inst.destroyed) {
				drops.splice(i, 1);
				continue;
			}
			let y = drop.y + drop.speed * move;
			if (y > span) y -= span;
			else if (y < -48) y += span;
			drop.y = y;
			try {
				inst.x = left + drop.x;
				inst.y = top + y;
			} catch (error) {
				drops.splice(i, 1);
			}
		}
		this.liftOverDeath();
	},

	liftOverDeath() {
		const over = globalThis.GameOverManager;
		if (!over?.active) return;
		const drops = this.drops;
		for (let i = 0; i < drops.length; i++) {
			const inst = drops[i].inst;
			if (!inst) continue;
			try { inst.moveToTop(); } catch (error) {}
		}
		const nodes = over.nodes || [];
		for (let i = 0; i < nodes.length; i++) {
			const node = nodes[i];
			if (!node || node === over.veil) continue;
			try { node.moveToTop(); } catch (error) {}
		}
	}
};
