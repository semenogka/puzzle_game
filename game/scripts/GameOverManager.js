globalThis.GameOverManager = {
	active: false,
	ready: false,
	elapsed: 0,
	duration: 0.55,
	readyAt: 0.4,
	runtime: null,
	layoutName: "",
	nodes: [],
	bound: false,

	easeOut(t) {
		const x = 1 - Math.min(1, Math.max(0, t));
		return 1 - x * x * x;
	},

	initialize(runtime) {
		if (this.bound) return;
		this.bound = true;
		this.runtime = runtime;
		runtime.addEventListener("tick", () => this.tick());
		runtime.addEventListener("keydown", (event) => this.onKey(event));
		runtime.addEventListener("pointerdown", () => this.requestRestart());
		runtime.addEventListener("layoutstart", () => this.dismiss());
	},

	copy(reason) {
		if (typeof reason === "string") {
			return { title: "Вы погибли", detail: reason, hint: "R  —  заново" };
		}
		const options = reason || {};
		return {
			title: options.title || "Вы погибли",
			detail: options.detail || options.text || "",
			hint: options.hint || "R  —  заново"
		};
	},

	show(runtime, player, reason) {
		if (this.active) return;
		this.initialize(runtime);
		this.runtime = runtime;
		this.layoutName = runtime.layout?.name || "";
		this.active = true;
		this.ready = false;
		this.elapsed = 0;
		this.nodes = [];
		globalThis.BoxManager?.dropAll(runtime);
		const playerManager = globalThis.PlayerManager;
		if (playerManager) {
			playerManager.velocityX = 0;
			playerManager.velocityY = 0;
			playerManager.runPlaying = false;
		}
		try { if (player) player.animationSpeed = 0; } catch (error) {}
		try { player?.stopAnimation?.(); } catch (error) {}
		globalThis.SoundManager?.stopAll();
		// A death during the bit rain leaves entryPhase on "bits" and hides the zone veil.
		if (typeof globalThis.TransitionManager?.reset === "function") globalThis.TransitionManager.reset();
		else if (globalThis.TransitionManager) globalThis.TransitionManager.pendingEntry = false;

		const allLayers = runtime.layout?.getAllLayers?.() || [];
		const layer = allLayers[allLayers.length - 1] || player?.layer || runtime.layout.getLayer(0);
		if (!layer) return;
		const layerRef = this.layerRef(layer);

		const view = layer.getViewport();
		const cx = (view.left + view.right) / 2;
		const cy = (view.top + view.bottom) / 2;
		const viewWidth = view.right - view.left;
		const viewHeight = view.bottom - view.top;

		const copy = this.copy(reason);
		const veil = this.panel(runtime, layerRef, cx, cy, viewWidth + 8, viewHeight + 8, 0);
		const card = this.panel(runtime, layerRef, cx, cy + 8, 680, 360, 0);
		const accent = this.accent(runtime, layerRef, cx, cy - 92);

		this.nodes = [veil, card, accent].filter(Boolean);
		for (const node of this.nodes) {
			if (typeof node.moveToLayer === "function") node.moveToLayer(layer);
			if (typeof node.moveToTop === "function") node.moveToTop();
		}
		this.veil = veil;
		this.card = card;
		this.cardWidth = 680;
		this.cardHeight = 360;
		this.openCopy(copy);
		this.apply(0);
	},

	openCopy(copy) {
		const old = document.getElementById("norm-gameover");
		if (old) old.remove();
		const root = document.createElement("div");
		root.id = "norm-gameover";
		root.style.position = "fixed";
		root.style.pointerEvents = "none";
		root.style.zIndex = "40";
		root.style.display = "none";
		root.style.overflow = "visible";
		const title = this.copyLine(copy.title, "rgb(247,245,237)");
		const detail = this.copyLine(copy.detail, "rgb(199,199,194)");
		const hint = this.copyLine(copy.hint, "rgb(158,189,209)");
		root.append(title, detail, hint);
		document.body.appendChild(root);
		this.copyRoot = root;
		this.copyTitle = title;
		this.copyDetail = detail;
		this.copyHint = hint;
	},

	copyLine(text, color) {
		const line = document.createElement("div");
		line.textContent = text || "";
		line.style.position = "absolute";
		line.style.left = "0";
		line.style.width = "100%";
		line.style.textAlign = "center";
		line.style.pointerEvents = "none";
		line.style.fontFamily = '"Correction Brush", sans-serif';
		line.style.fontWeight = "400";
		line.style.lineHeight = "1";
		line.style.whiteSpace = "pre";
		line.style.color = color;
		return line;
	},

	gameCanvas() {
		const own = this.copyRoot;
		const list = document.querySelectorAll("canvas");
		let best = null;
		let area = 0;
		for (let i = 0; i < list.length; i++) {
			const canvas = list[i];
			if (canvas === own) continue;
			if (canvas.id === "norm-binary-veil" || canvas.id === "norm-glitch-pass" || canvas.id === "norm-door-shards") continue;
			const box = canvas.getBoundingClientRect();
			const size = box.width * box.height;
			if (size > area) {
				area = size;
				best = canvas;
			}
		}
		return best;
	},

	paintCopy(eased) {
		const root = this.copyRoot;
		if (!root) return;
		const host = this.gameCanvas();
		const layer = this.runtime?.layout?.getLayer?.(0);
		const view = layer?.getViewport?.();
		if (!host || !view) {
			root.style.display = "none";
			return;
		}
		const rect = host.getBoundingClientRect();
		const viewHeight = view.bottom - view.top;
		if (rect.width < 8 || rect.height < 8 || viewHeight < 8) {
			root.style.display = "none";
			return;
		}
		const scale = rect.height / viewHeight;
		root.style.display = "block";
		root.style.left = rect.left + "px";
		root.style.top = rect.top + "px";
		root.style.width = rect.width + "px";
		root.style.height = rect.height + "px";
		root.style.opacity = String(eased);
		const mid = (view.top + view.bottom) * 0.5;
		this.placeLine(this.copyTitle, mid - 48, 68, scale, view, rect);
		this.placeLine(this.copyDetail, mid + 28, 28, scale, view, rect);
		this.placeLine(this.copyHint, mid + 108, 22, scale, view, rect);
		if (this.copyDetail) this.copyDetail.style.display = this.copyDetail.textContent ? "block" : "none";
	},

	placeLine(line, layoutY, sizePt, scale, view, rect) {
		if (!line) return;
		const span = view.bottom - view.top;
		const y = ((layoutY - view.top) / span) * rect.height;
		line.style.top = y + "px";
		line.style.fontSize = (sizePt * scale * 96 / 72) + "px";
		line.style.transform = "translateY(-50%)";
	},

	closeCopy() {
		if (this.copyRoot) this.copyRoot.remove();
		this.copyRoot = null;
		this.copyTitle = null;
		this.copyDetail = null;
		this.copyHint = null;
	},

	layerRef(layer) {
		if (typeof layer === "number" || typeof layer === "string") return layer;
		if (typeof layer?.index === "number") return layer.index;
		if (typeof layer?.name === "string") return layer.name;
		return 0;
	},

	panel(runtime, layer, x, y, width, height, opacity) {
		const type = runtime.objects["Спрайт"];
		if (!type) return null;
		const inst = type.createInstance(layer, x, y);
		inst.width = width;
		inst.height = height;
		inst.opacity = opacity;
		return inst;
	},

	accent(runtime, layer, x, y) {
		const type = runtime.objects.Box;
		if (!type) return null;
		const inst = type.createInstance(layer, x, y);
		try {
			if (typeof inst.setAnimation === "function") inst.setAnimation("SquareBlue");
		} catch (error) {
			// The accent is decorative if the animation name is unavailable.
		}
		inst.width = 92;
		inst.height = 6;
		inst.opacity = 0;
		const drag = inst.behaviors?.["Перетаскивание"] || inst.behaviors?.["DragDrop"];
		if (drag) drag.isEnabled = false;
		return inst;
	},

	apply(progress) {
		const eased = this.easeOut(progress);
		if (this.veil) this.veil.opacity = 0.9 * eased;
		if (this.card) {
			const scale = 0.9 + 0.1 * eased;
			this.card.width = this.cardWidth * scale;
			this.card.height = this.cardHeight * scale;
			this.card.opacity = eased;
		}
		for (const node of this.nodes) {
			if (!node || node === this.veil || node === this.card) continue;
			node.opacity = eased;
		}
		this.paintCopy(eased);
	},

	tick() {
		if (!this.active || !this.runtime) return;
		if (this.layoutName && this.runtime.layout?.name !== this.layoutName) {
			this.dismiss();
			return;
		}
		this.elapsed += Math.min(this.runtime.dt || 0, 0.05);
		this.apply(Math.min(1, this.elapsed / this.duration));
		if (this.elapsed >= this.readyAt) this.ready = true;
	},

	onKey(event) {
		const code = (event.code || "").toLowerCase();
		if (code === "enter" || code === "numpadenter" || code === "space") {
			this.requestRestart();
		}
	},

	requestRestart() {
		if (!this.active || !this.ready || !this.runtime) return;
		const runtime = this.runtime;
		const layoutName = this.layoutName || runtime.layout?.name;
		this.dismiss();
		if (globalThis.RestartManager?.restart) {
			globalThis.RestartManager.restart(runtime);
			return;
		}
		if (typeof globalThis.TransitionManager?.reset === "function") globalThis.TransitionManager.reset();
		else if (globalThis.TransitionManager) globalThis.TransitionManager.pendingEntry = false;
		if (!layoutName) return;
		globalThis.RuntimeLoop?.stop?.();
		runtime.goToLayout(layoutName);
	},

	dismiss() {
		for (const node of this.nodes) {
			try {
				node?.destroy?.();
			} catch (error) {
				// The layout change can destroy instances first.
			}
		}
		this.nodes = [];
		this.veil = null;
		this.card = null;
		this.closeCopy();
		this.active = false;
		this.ready = false;
		this.elapsed = 0;
	}
};
