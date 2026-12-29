globalThis.HandsManager = {
	runtime: null,
	hands: [],
	flashes: [],
	time: 0,

	release() {
		this.runtime = null;
		this.hands = [];
		this.flashes = [];
		this.time = 0;
	},

	list(name) {
		let items = null;
		try {
			items = this.runtime?.objects?.[name]?.getAllInstances?.();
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

	red(box) {
		if (!box || box.destroyed) return false;

		const name = String(box.animationName || "").toLowerCase();
		if (name === "square") return true;

		let tags = "";
		try {
			if (typeof box.getAllTags === "function") tags = [...box.getAllTags()].join(" ");
			else tags = String(box.tags || "");
		} catch (error) {
			tags = "";
		}
		tags = tags.toLowerCase();
		if (tags.includes("red") || tags.includes("крас")) return true;

		const color = box.colorRgb;
		return !!(color && color[0] > 0.65 && color[1] < 0.4 && color[2] < 0.4);
	},

	holdingRed() {
		const boxes = this.list("Box");
		for (let i = 0; i < boxes.length; i++) {
			const box = boxes[i];
			if (!this.red(box)) continue;
			const drag = box.behaviors?.["Перетаскивание"] || box.behaviors?.["DragDrop"];
			if (drag && (drag.isDragging || drag.dragging)) return true;
		}
		return false;
	},

	hideFlash() {
		for (let i = 0; i < this.flashes.length; i++) {
			const flash = this.flashes[i];
			if (!flash || flash.destroyed) continue;
			flash.isVisible = false;
			flash.opacity = 0;
		}
	},

	begin(runtime) {
		this.release();
		this.runtime = runtime;
		if (runtime?.layout?.name !== "Level3") return;

		const hands = this.list("hands_4_layer");
		for (let i = 0; i < hands.length; i++) {
			const inst = hands[i];
			this.hands.push({
				inst,
				x: inst.x,
				y: inst.y,
				width: inst.width,
				height: inst.height,
				angle: inst.angle || 0
			});
		}

		this.flashes = this.list("rorschach_red_flash");
		this.hideFlash();
	},

	step(runtime, dt) {
		if (runtime?.layout?.name !== "Level3" || !this.hands.length && !this.flashes.length) return;

		const step = dt > 0 ? Math.min(dt, 0.05) : 0;
		this.time += step;
		const t = this.time;

		for (let i = 0; i < this.hands.length; i++) {
			const hand = this.hands[i];
			const inst = hand.inst;
			if (!inst || inst.destroyed) continue;

			const phase = i * 0.7;
			const sway = Math.sin(t * 0.65 + phase) * 7 + Math.sin(t * 1.7 + phase) * 2.5;
			const bob = Math.cos(t * 0.85 + phase) * 5;
			const breathe = 1 + Math.sin(t * 1.15 + phase) * 0.016;

			inst.x = hand.x + sway;
			inst.y = hand.y + bob;
			inst.width = hand.width * breathe;
			inst.height = hand.height * breathe;
			inst.angle = hand.angle + Math.sin(t * 0.45 + phase) * 0.012;
		}

		const show = this.holdingRed();
		for (let i = 0; i < this.flashes.length; i++) {
			const flash = this.flashes[i];
			if (!flash || flash.destroyed) continue;
			if (!show) {
				flash.isVisible = false;
				flash.opacity = 0;
				continue;
			}

			const blink = Math.sin(t * 21 + i) * Math.sin(t * 9.5 + i * 1.3);
			flash.isVisible = true;
			flash.opacity = blink > 0.2 ? 0.92 : 0.28;
		}
	}
};
