
globalThis.GlassesManager = {
	active: false,
	runtime: null,
	bound: false,
	stepTick: -1,
	shown: 0,
	target: 0,
	duration: 0.12,
	prevDown: false,
	veil: null,
	veilOpacity: 0,
	plain: [],
	pink: [],
	buffer: [],
	sized: false,

	ease(t) {
		const x = Math.min(1, Math.max(0, t));
		return x * x * (3 - 2 * x);
	},

	hasTag(inst, tag) {
		if (!inst || !tag) return false;

		try {
			if (typeof inst.hasTag === "function" && inst.hasTag(tag)) return true;

			const raw = inst.tags ?? inst.tag ?? "";
			const list = Array.isArray(raw) ? raw : String(raw).split(/\s+/);

			return list.includes(tag);
		} catch (error) {
			return false;
		}
	},

	role(inst) {
		if (this.hasTag(inst, "pink")) return "pink";
		if (this.hasTag(inst, "plain")) return "plain";
		return "";
	},

	keyDown() {
		const keys = globalThis.PlayerManager?.keys;
		if (!keys) return false;

		return keys.has("keye") || keys.has("e");
	},

	blocked() {
		if (globalThis.PauseManager?.paused) return true;
		if (globalThis.GameOverManager?.active) return true;
		if (this.transitioning()) return true;

		return false;
	},

	transitioning() {
		const transition = globalThis.TransitionManager;

		return !!(
			transition &&
			(transition.active || transition.entryActive)
		);
	},

	covers(name) {
		if (!name) return false;
		if (name === "FinalLevelF1" || name === "FinalLevelF3" || name === "FinalLevelF6") return true;
		if (!name.startsWith("Level")) return false;

		const number = Number(name.slice(5));

		return Number.isFinite(number) && number >= 16;
	},

	bind(runtime) {
		if (this.bound || !runtime) return;

		try {
			runtime.addEventListener("tick", () => {
				if (globalThis.PauseManager?.paused) return;
				this.follow(runtime);
			});

			this.bound = true;
		} catch (error) {
			this.bound = false;
		}
	},

	follow(runtime) {
		if (!runtime) return;

		const name = runtime.layout?.name;

		if (!this.covers(name)) {
			this.hideVeil();
			if (this.active) this.release();
			return;
		}

		if (this.transitioning()) {
			this.hideVeil();
			this.stepTick = runtime.tickCount;
			return;
		}

		if (!this.active || this.runtime !== runtime) {
			this.initialize(runtime);
			return;
		}

		if (this.stepTick === runtime.tickCount) {
			this.placeVeil();
			this.finishDrag();
			return;
		}

		this.preUpdate(Math.min(runtime.dt || 0, 0.05));
		this.finishDrag();
	},

	dropDom() {
		try {
			const old = document.getElementById("norm-pink-filter");
			if (old) old.remove();
		} catch (error) {}
	},

	hideVeil() {
		this.dropDom();

		const veil = this.veil;

		if (!this.alive(veil)) return;

		try {
			veil.opacity = 0;
			veil.isVisible = false;
		} catch (error) {}
	},

	alive(inst) {
		if (!inst) return false;

		try {
			if (inst.destroyed || inst.isDestroyed) return false;
			if (typeof inst.opacity !== "number") return false;

			return true;
		} catch (error) {
			return false;
		}
	},

	discardVeil() {
		const veil = this.veil;

		this.veil = null;
		this.sized = false;

		if (!this.alive(veil)) return;

		try {
			veil.destroy();
		} catch (error) {}
	},

	ensureVeil() {
		if (this.alive(this.veil)) return this.veil;

		this.discardVeil();

		const runtime = this.runtime;
		const type = runtime?.objects?.Pink;

		if (!type || typeof type.createInstance !== "function") return null;

		let inst = null;

		try {
			inst = type.createInstance(0, 0, 0);
		} catch (error) {
			return null;
		}

		if (!this.alive(inst)) return null;

		this.veil = inst;
		this.sized = false;

		return inst;
	},

	initialize(runtime) {
		this.release();

		if (!runtime) return;

		this.runtime = runtime;
		this.active = true;
		this.shown = 0;
		this.target = 0;
		this.veilOpacity = 0;
		this.stepTick = -1;

		this.collect(runtime);
		this.apply(0);
		this.placeVeil();

		this.prevDown = this.keyDown();
	},

	release() {
		const veil = this.veil;

		this.active = false;
		this.veil = null;
		this.sized = false;

		this.plain.length = 0;
		this.pink.length = 0;
		this.buffer.length = 0;

		this.shown = 0;
		this.target = 0;
		this.veilOpacity = 0;
		this.runtime = null;
		this.stepTick = -1;

		if (this.alive(veil)) {
			try {
				veil.destroy();
			} catch (error) {}
		}

		this.dropDom();
	},

	collect(runtime) {
		if (!runtime?.objects) return;

		const take = (inst, fromGround) => {
			if (!this.alive(inst)) return;

			if (this.hasTag(inst, "veil")) {
				this.veil = inst;
				return;
			}

			const role = this.role(inst);
			if (!role) return;

			const drag = inst.behaviors?.["Перетаскивание"] || inst.behaviors?.["DragDrop"];
			let canDrag = false;

			try {
				canDrag = !!(drag && drag.isEnabled !== false);
			} catch (error) {
				canDrag = !!drag;
			}

			const item = {
				inst,
				x: inst.x,
				y: inst.y,
				fromGround,
				collide: fromGround,
				canDrag
			};

			if (role === "pink") {
				this.pink.push(item);
			} else {
				this.plain.push(item);
			}
		};

		const collectType = (type, fromGround) => {
			if (!type || typeof type.getAllInstances !== "function") return;

			try {
				const instances = type.getAllInstances();

				for (let i = 0; i < instances.length; i++) {
					take(instances[i], fromGround);
				}
			} catch (error) {}
		};

		collectType(runtime.objects.Ground, true);
		collectType(runtime.objects.Box, false);
		collectType(runtime.objects["ы"], false);
		collectType(runtime.objects["Текст"], false);
		collectType(runtime.objects.BackGrounds1, false);
		collectType(runtime.objects.BackGrounds2, false);
		collectType(runtime.objects.BackGrounds3, false);
	},

	preUpdate(deltaTime) {
		if (!this.active || !this.runtime) return;

		this.stepTick = this.runtime.tickCount;

		if (this.transitioning()) {
			this.hideVeil();
			return;
		}

		const dt = Number.isFinite(deltaTime) && deltaTime > 0
			? deltaTime
			: 0;

		const down = this.keyDown();

		if (!this.blocked() && down && !this.prevDown) {
			this.target = this.target > 0.5 ? 0 : 1;
		}

		this.prevDown = down;

		const step = dt / Math.max(this.duration, 0.001);

		if (this.shown < this.target) {
			this.shown = Math.min(this.target, this.shown + step);
		} else if (this.shown > this.target) {
			this.shown = Math.max(this.target, this.shown - step);
		}

		this.apply(this.ease(this.shown));
		this.placeVeil();
	},

	sync(inst) {
		if (!this.active || !this.alive(inst)) return;

		const role = this.role(inst);

		const list = role === "pink"
			? this.pink
			: role === "plain"
				? this.plain
				: null;

		if (!list) return;

		const fade = this.ease(this.shown);
		const offset = role === "pink"
			? (1 - fade) * 24
			: -fade * 18;

		for (let i = 0; i < list.length; i++) {
			const item = list[i];

			if (item.inst !== inst || item.collide) continue;

			item.x = inst.x;
			item.y = item.canDrag ? inst.y : inst.y - offset;
		}
	},

	draggable(inst) {
		if (!this.active || !this.role(inst)) return true;

		try {
			if (inst.isVisible === false) return false;
			if (typeof inst.opacity === "number" && inst.opacity <= 0.03) return false;
		} catch (error) {
			return false;
		}

		return true;
	},

	armDrag(item, visible) {
		if (!item?.canDrag) return;

		const inst = item.inst;
		const behavior = inst?.behaviors?.["Перетаскивание"]
			|| inst?.behaviors?.["DragDrop"];

		if (!behavior) return;

		if (!visible) {
			item.dragPaused = true;

			try {
				if ((behavior.isDragging || behavior.dragging) && typeof behavior.drop === "function") {
					behavior.drop();
				}
			} catch (error) {}

			try { behavior.isEnabled = false; } catch (error) {}
			return;
		}

		if (!item.dragPaused) return;

		try { behavior.isEnabled = true; } catch (error) {}
	},

	finishDrag() {
		const resume = (list) => {
			for (let i = 0; i < list.length; i++) {
				const item = list[i];

				if (!item?.dragPaused || !item.canDrag) continue;

				const inst = item.inst;

				if (!this.alive(inst)) continue;

				try {
					if (inst.isVisible === false || inst.opacity <= 0.03) continue;
				} catch (error) {
					continue;
				}

				const boxes = globalThis.BoxManager;

				if (boxes?.dragHeld || boxes?.motions?.has(inst) || boxes?.lockedBoxes?.has(inst)) continue;

				const behavior = inst.behaviors?.["Перетаскивание"] || inst.behaviors?.["DragDrop"];

				if (!behavior) {
					item.dragPaused = false;
					continue;
				}

				try { behavior.isEnabled = true; } catch (error) {}

				item.dragPaused = false;
			}
		};

		resume(this.plain);
		resume(this.pink);
	},

	dragging(inst) {
		try {
			const drag = inst?.behaviors?.["Перетаскивание"]
				|| inst?.behaviors?.["DragDrop"];

			return !!(drag && (drag.isDragging || drag.dragging));
		} catch (error) {
			return false;
		}
	},

	place(item, offset) {
		const inst = item?.inst;

		if (!this.alive(inst)) return;

		try {
			if (item.canDrag) offset = 0;

			if (item.collide) {
				inst.y = item.y;
				return;
			}

			if (this.dragging(inst)) {
				item.y = inst.y - offset;
				item.x = inst.x;
				return;
			}

			inst.y = item.y + offset;
		} catch (error) {}
	},

	apply(visual) {
		if (!this.active) return;

		const fade = Math.min(1, Math.max(0, visual));

		const update = (list, role) => {
			for (let i = list.length - 1; i >= 0; i--) {
				const item = list[i];
				const inst = item.inst;

				if (!this.alive(inst)) {
					list.splice(i, 1);
					continue;
				}

				const opacity = role === "plain" ? 1 - fade : fade;
				const visible = opacity > 0.03;

				try {
					inst.opacity = opacity;
					inst.isVisible = visible;
				} catch (error) {
					continue;
				}

				this.armDrag(item, visible);

				const offset = role === "plain"
					? -fade * 18
					: (1 - fade) * 24;

				this.place(item, item.collide ? 0 : offset);
			}
		};

		update(this.plain, "plain");
		update(this.pink, "pink");

		let wash = fade;

		if (this.target >= 1 && this.shown < 1) {
			wash = Math.min(
				1,
				fade + Math.sin(this.shown * Math.PI) * 0.16
			);
		}

		this.veilOpacity = wash * 0.38;
	},

	placeVeil() {
		if (!this.covers(this.runtime?.layout?.name)) {
			this.hideVeil();
			return;
		}

		if (this.veilOpacity <= 0.012) {
			this.hideVeil();
			return;
		}

		const veil = this.ensureVeil();
		if (!veil) return;

		const layer = this.runtime?.layout?.getLayer?.(0);

		if (!layer || typeof layer.getViewport !== "function") return;

		let view = null;

		try {
			view = layer.getViewport();
		} catch (error) {
			return;
		}

		if (!view) return;

		const left = Number(view.left);
		const right = Number(view.right);
		const top = Number(view.top);
		const bottom = Number(view.bottom);

		if (![left, right, top, bottom].every(Number.isFinite)) return;

		const viewW = Math.max(right - left, 8);
		const viewH = Math.max(bottom - top, 8);

		try {
			if (
				!this.sized ||
				Math.abs(veil.width - viewW) > 1 ||
				Math.abs(veil.height - viewH) > 1
			) {
				veil.width = viewW;
				veil.height = viewH;
				this.sized = true;
			}

			veil.x = (left + right) / 2;
			veil.y = (top + bottom) / 2;
			veil.opacity = this.veilOpacity;
			veil.isVisible = true;

			if (typeof veil.moveToTop === "function") {
				veil.moveToTop();
			}
		} catch (error) {
			this.discardVeil();
		}
	},

	present(inst) {
		if (!this.alive(inst)) return false;

		const role = this.role(inst);

		if (role !== "plain" && role !== "pink") return true;

		let amount = this.shown;

		try {
			const drag = inst.behaviors?.["Перетаскивание"] || inst.behaviors?.["DragDrop"];
			if (drag) amount = this.target;
		} catch (error) {}

		if (role === "plain") return amount < 0.85;
		return amount > 0.2;
	},

	solids(grounds) {
		const out = this.buffer;
		let count = 0;

		const showPlain = this.shown < 0.85;
		const showPink = this.shown > 0.2;

		const push = (inst) => {
			if (!this.alive(inst)) return;
			out[count++] = inst;
		};

		if (grounds) {
			for (let i = 0; i < grounds.length; i++) {
				if (this.present(grounds[i])) push(grounds[i]);
			}
		}

		if (showPlain) {
			for (let i = 0; i < this.plain.length; i++) {
				const item = this.plain[i];

				if (item.collide && !item.fromGround) {
					push(item.inst);
				}
			}
		}

		if (showPink) {
			for (let i = 0; i < this.pink.length; i++) {
				const item = this.pink[i];

				if (item.collide && !item.fromGround) {
					push(item.inst);
				}
			}
		}

		out.length = count;

		return out;
	}
};
