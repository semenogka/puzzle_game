globalThis.VeilManager = {
	bound: false,
	runtime: null,
	canvas: null,
	ctx: null,
	tile: null,
	fields: [],
	layoutName: "",
	active: false,
	clock: 0,

	bind(runtime) {
		if (this.bound || !runtime) return;
		this.bound = true;
		this.runtime = runtime;
		this.paintTile();
		this.ensureCanvas();
		runtime.addEventListener("beforelayoutstart", () => {
			this.release();
			// Same-layout restart can keep the old what sprites, still marked open.
			this.seal = true;
		});
		runtime.addEventListener("afterlayoutstart", () => this.begin());
		runtime.addEventListener("tick", () => {
			if (this.wanted() && !this.fresh()) this.begin();
			this.step(Math.min(runtime.dt || 0, 0.05));
		});
	},

	ensureCanvas() {
		if (this.canvas) return;
		const old = document.getElementById("norm-binary-veil");
		if (old) old.remove();
		const canvas = document.createElement("canvas");
		canvas.id = "norm-binary-veil";
		canvas.style.position = "fixed";
		canvas.style.pointerEvents = "none";
		canvas.style.zIndex = "4";
		canvas.style.display = "none";
		document.body.appendChild(canvas);
		this.canvas = canvas;
		this.ctx = canvas.getContext("2d", { alpha: true });
	},

	paintTile() {
		const tile = document.createElement("canvas");
		tile.width = 240;
		tile.height = 160;
		const ctx = tile.getContext("2d");
		ctx.fillStyle = "#121416";
		ctx.fillRect(0, 0, tile.width, tile.height);
		ctx.font = "13px Consolas, monospace";
		ctx.textBaseline = "top";
		let bit = 1;
		for (let y = 0; y < tile.height; y += 16) {
			for (let x = 0; x < tile.width; x += 12) {
				bit = (bit * 17 + x + y) % 2;
				ctx.fillStyle = bit ? "rgba(168,172,176,0.92)" : "rgba(92,96,100,0.8)";
				ctx.fillText(bit ? "1" : "0", x, y);
			}
		}
		this.tile = tile;
	},

	wanted() {
		const name = this.runtime?.layout?.name;
		return name === "Level7" || name === "Level15";
	},

	release() {
		this.fields.length = 0;
		this.active = false;
		this.layoutName = "";
		this.clock = 0;
		if (this.canvas) this.canvas.style.display = "none";
	},

	hideMark(inst) {
		try { inst.opacity = 0; } catch (error) {}
		try { inst.collisionsEnabled = false; } catch (error) {}
	},

	fresh() {
		if (!this.active || this.layoutName !== this.runtime?.layout?.name || !this.fields.length) return false;
		for (let i = 0; i < this.fields.length; i++) {
			const inst = this.fields[i].inst;
			if (!inst || inst.destroyed || inst.isDestroyed) return false;
		}
		return true;
	},

	begin() {
		if (!this.wanted()) return;
		if (this.fresh()) return;
		const seal = this.seal;
		this.release();
		this.seal = seal;
		const type = this.runtime.objects?.what;
		const list = type?.getAllInstances?.() || [];
		if (!list.length) return;
		const fields = this.fields;
		for (let i = 0; i < list.length; i++) {
			const inst = list[i];
			if (!inst || inst.destroyed || inst.isDestroyed) continue;
			if (seal) {
				try { inst.isVisible = true; } catch (error) {}
			}
			this.hideMark(inst);
			const width = inst.width || 0;
			const height = inst.height || 0;
			if (width < 8 || height < 8) continue;
			fields.push({
				inst,
				left: inst.x - width * 0.5,
				right: inst.x + width * 0.5,
				top: inst.y - height * 0.5,
				bottom: inst.y + height * 0.5,
				fade: 1
			});
		}
		if (!fields.length) return;
		this.seal = false;
		this.layoutName = this.runtime.layout.name;
		this.active = true;
		this.step(0);
	},

	gameCanvas() {
		const list = document.querySelectorAll("canvas");
		let best = null;
		let area = 0;
		for (let i = 0; i < list.length; i++) {
			const canvas = list[i];
			if (canvas === this.canvas) continue;
			const box = canvas.getBoundingClientRect();
			const size = box.width * box.height;
			if (size > area) {
				area = size;
				best = canvas;
			}
		}
		return best;
	},

	place(canvas) {
		const host = this.gameCanvas();
		if (!host) {
			this.canvas.style.display = "none";
			return null;
		}
		const rect = host.getBoundingClientRect();
		if (rect.width < 8 || rect.height < 8) {
			this.canvas.style.display = "none";
			return null;
		}
		const width = Math.round(rect.width);
		const height = Math.round(rect.height);
		if (canvas.width !== width) canvas.width = width;
		if (canvas.height !== height) canvas.height = height;
		canvas.style.display = "block";
		canvas.style.left = rect.left + "px";
		canvas.style.top = rect.top + "px";
		canvas.style.width = width + "px";
		canvas.style.height = height + "px";
		return rect;
	},

	cssPoint(layer, x, y) {
		try {
			const point = layer.layerToCssPx(x, y);
			if (!point) return null;
			const px = Array.isArray(point) ? point[0] : point.x;
			const py = Array.isArray(point) ? point[1] : point.y;
			if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
			return { x: px, y: py };
		} catch (error) {
			return null;
		}
	},

	screenRect(layer, field, rect) {
		const a = this.cssPoint(layer, field.left, field.top);
		const b = this.cssPoint(layer, field.right, field.bottom);
		if (!a || !b) return null;
		const left = Math.min(a.x, b.x) - rect.left;
		const top = Math.min(a.y, b.y) - rect.top;
		const right = Math.max(a.x, b.x) - rect.left;
		const bottom = Math.max(a.y, b.y) - rect.top;
		if (right - left < 4 || bottom - top < 4) return null;
		return { left, top, right, bottom };
	},

	entered(player, field) {
		let box = null;
		try {
			box = player.getBoundingBox();
		} catch (error) {
			box = null;
		}
		if (!box) {
			const halfW = (player.width || 63) * 0.5;
			const halfH = (player.height || 73) * 0.5;
			box = {
				left: player.x - halfW,
				right: player.x + halfW,
				top: player.y - halfH,
				bottom: player.y + halfH
			};
		}
		return box.right > field.left && box.left < field.right && box.bottom > field.top && box.top < field.bottom;
	},

	drawField(ctx, area, fade, shiftX, shiftY) {
		const tile = this.tile;
		const width = area.right - area.left;
		const height = area.bottom - area.top;
		const tw = tile.width;
		const th = tile.height;
		const ox = ((shiftX % tw) + tw) % tw;
		const oy = ((shiftY % th) + th) % th;
		ctx.save();
		ctx.beginPath();
		ctx.rect(area.left, area.top, width, height);
		ctx.clip();
		ctx.globalAlpha = fade;
		const x0 = area.left - ox;
		const y0 = area.top - oy;
		for (let y = y0; y < area.bottom; y += th) {
			for (let x = x0; x < area.right; x += tw) {
				ctx.drawImage(tile, x, y);
			}
		}
		ctx.restore();
	},

	step(dt) {
		if (!this.active) return;
		const canvas = this.canvas;
		const ctx = this.ctx;
		if (!canvas || !ctx || this.runtime?.layout?.name !== this.layoutName) {
			this.release();
			return;
		}
		const transition = globalThis.TransitionManager;
		const fields = this.fields;
		const closed = new Array(fields.length);
		for (let i = 0; i < fields.length; i++) {
			const mark = fields[i].inst;
			if (!mark || mark.destroyed || mark.isDestroyed) continue;
			try { closed[i] = mark.isVisible !== false; } catch (error) { closed[i] = true; }
			try { mark.opacity = 0; } catch (error) {}
		}
		const phase = transition?.entryPhase;
		const rain = transition && (transition.active || phase === "bits");
		if (rain) {
			canvas.style.display = "none";
			return;
		}
		const arriving = !!(transition && transition.entryActive);
		const dead = !!globalThis.GameOverManager?.active;
		const paused = !!globalThis.PauseManager?.paused;
		if (!paused) this.clock += dt;
		const player = this.runtime.objects?.Player?.getFirstInstance?.();
		let shown = 0;
		for (let i = 0; i < fields.length; i++) {
			const field = fields[i];
			if (field.fade <= 0) continue;
			const inside = !!(player && this.entered(player, field));
			const opened = !dead && !arriving && (closed[i] === false || inside);
			if (opened && !paused) field.fade = Math.max(0, field.fade - dt * 1.35);
			if (field.fade > 0) shown += 1;
		}
		if (!shown) {
			canvas.style.display = "none";
			return;
		}
		const rect = this.place(canvas);
		const layer = this.runtime.layout?.getLayer?.(0);
		if (!rect || !layer || typeof layer.layerToCssPx !== "function") return;
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		const shiftX = this.clock * 22;
		const shiftY = this.clock * 46;
		for (let i = 0; i < fields.length; i++) {
			const field = fields[i];
			if (field.fade <= 0) continue;
			const area = this.screenRect(layer, field, rect);
			if (!area) continue;
			this.drawField(ctx, area, field.fade, shiftX, shiftY);
		}
	}
};
