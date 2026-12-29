globalThis.FinalDirector = {
	bound: false,
	blocking: false,
	live: false,
	passed: false,
	remaining: 600,
	limit: 600,
	pending: "FinalLevelF1",
	mode: "",
	elapsed: 0,
	line: 0,
	chars: 0,
	hold: 0,
	ox: 0,
	oy: 0,
	rumble: 0,
	runtime: null,
	root: null,
	timer: null,
	digits: null,
	bar: null,
	code: null,
	slots: [],
	faults: [
		"SYSTEM FAILURE",
		"ERR 0x21  MEMORY BREACH",
		"STACK // NULL PLAYER",
		"SIGNAL LOST",
		"PROTOCOL FINAL",
		"10:00"
	],
	ending: [
		"TIME OVER",
		"RESCUE FAILED",
		"ИГРОКА НЕ УСПЕЛИ СПАСТИ",
		"CONNECTION CLOSED"
	],
	fragments: [
		"if (alive) rescue(player)",
		"catch (e) { world.break() }",
		"0x4F  null.ref",
		"while (time > 0) hold()",
		"ERR_STACK_OVERFLOW",
		"mem[0x21] = corrupted",
		"return false; // saved",
		"throw new End()"
	],

	bind(runtime) {
		if (this.bound || !runtime) return;
		this.bound = true;
		this.runtime = runtime;
		runtime.addEventListener("beforelayoutstart", () => this.enter(runtime));
		runtime.addEventListener("tick", () => this.step(runtime));
	},

	final(name) {
		return typeof name === "string" && name.indexOf("FinalLevel") === 0;
	},

	intercept(runtime, player, nextLayout) {
		const name = runtime?.layout?.name || "";
		if (this.blocking) return true;
		if (name === "Level21" && nextLayout === "Menu" && !this.live) {
			this.pending = "FinalLevelF1";
			this.play(runtime, "intro");
			return true;
		}
		if (this.live && nextLayout === "Menu" && this.final(name)) {
			this.stopRun();
			return false;
		}
		return false;
	},

	interceptMenu(runtime, layout) {
		if (!runtime || !this.final(layout) || this.live || this.blocking) return false;
		this.pending = layout;
		this.play(runtime, "intro");
		return true;
	},

	play(runtime, mode) {
		if (!runtime || this.blocking) return;
		this.runtime = runtime;
		this.mode = mode;
		this.blocking = true;
		this.elapsed = 0;
		this.line = 0;
		this.chars = 0;
		this.hold = 0;
		this.clearShake();
		this.hideTimer();
		this.hideCode();
		this.mountCut();
		globalThis.MusicManager?.fadeOut?.(0.6);
	},

	fail(runtime) {
		if (this.blocking || !this.live) return;
		this.live = false;
		this.remaining = 0;
		this.paintTimer();
		this.play(runtime, "bad");
	},

	stopRun() {
		this.passed = true;
		this.dismiss();
	},

	dismiss() {
		this.live = false;
		this.dropHud();
		this.clearShake();
	},

	passing() {
		const transition = globalThis.TransitionManager;
		return !!(transition && (transition.active || transition.entryActive));
	},

	enter(runtime) {
		this.runtime = runtime || this.runtime;
		const name = this.runtime?.layout?.name || "";
		if (this.blocking) return;
		if (!this.final(name)) {
			this.dismiss();
			this.dropCut();
			return;
		}
		if (this.passed || this.passing()) {
			this.hideTimer();
			this.hideCode();
			this.clearShake();
			return;
		}
		if (!this.live) {
			this.live = true;
			this.remaining = this.limit;
		}
		this.showTimer();
		this.showCode();
		this.placeTimer();
		this.paintTools();
	},

	step(runtime) {
		this.runtime = runtime || this.runtime;
		const dt = Math.min(this.runtime?.dt || 0, 0.05);
		if (this.blocking) {
			this.cut(dt);
			return;
		}
		const name = this.runtime?.layout?.name || "";
		if (!this.final(name)) {
			if (this.live || this.timer || this.code || this.tools || this.shakeLayer) this.dismiss();
			return;
		}
		if (this.passed) {
			this.hideTimer();
			this.hideCode();
			this.clearShake();
			return;
		}
		if (this.passing()) {
			this.hideTimer();
			this.hideCode();
			if (globalThis.PauseManager?.paused) return;
			if (!this.live) return;
			this.remaining -= dt;
			if (this.remaining <= 0) {
				this.remaining = 0;
				this.fail(this.runtime);
			}
			return;
		}
		if (!this.live) {
			this.live = true;
			this.remaining = this.limit;
		}
		this.showTimer();
		this.showCode();
		this.placeTimer();
		if (globalThis.PauseManager?.paused) return;
		this.remaining -= dt;
		if (this.remaining <= 0) {
			this.remaining = 0;
			this.fail(this.runtime);
			return;
		}
		this.paintTimer();
		this.paintTools();
		this.shake(dt);
		this.typeCode(dt);
	},

	lines() {
		return this.mode === "bad" ? this.ending : this.faults;
	},

	cut(dt) {
		this.elapsed += dt;
		this.glitchWait = (this.glitchWait || 0) - dt;
		if (this.glitchWait <= 0) {
			this.glitchWait = 0.55;
			this.glitch();
		}
		const list = this.lines();
		const node = this.root?.querySelector?.("[data-line]");
		if (!node) return;
		if (this.line >= list.length) {
			this.hold += dt;
			if (this.hold < (this.mode === "bad" ? 1.6 : 0.9)) return;
			this.depart();
			return;
		}
		const text = list[this.line];
		this.chars += dt * 28;
		const count = Math.min(text.length, Math.floor(this.chars));
		node.textContent = text.slice(0, count);
		if (count < text.length) return;
		this.hold += dt;
		if (this.hold < 0.35) return;
		this.line += 1;
		this.chars = 0;
		this.hold = 0;
		if (this.line < list.length) node.textContent = "";
	},

	depart() {
		const runtime = this.runtime;
		const mode = this.mode;
		const pending = this.pending || "FinalLevelF1";
		this.blocking = false;
		this.mode = "";
		this.dropCut();
		if (mode === "bad") {
			this.stopRun();
			globalThis.RuntimeLoop?.stop?.();
			try { runtime?.goToLayout?.("Menu"); } catch (error) {
				if (globalThis.RuntimeLoop) globalThis.RuntimeLoop.leaving = false;
			}
			return;
		}
		this.passed = false;
		this.live = true;
		this.remaining = this.limit;
		globalThis.MusicManager?.start?.(runtime, "Final.webm");
		globalThis.RuntimeLoop?.stop?.();
		try { runtime?.goToLayout?.(pending); } catch (error) {
			if (globalThis.RuntimeLoop) globalThis.RuntimeLoop.leaving = false;
		}
	},

	mountCut() {
		this.dropCut();
		const root = document.createElement("div");
		root.id = "norm-final-cut";
		root.style.cssText = "position:fixed;inset:0;z-index:40;background:#050505;pointer-events:auto;overflow:hidden;";
		const canvas = document.createElement("canvas");
		canvas.width = 960;
		canvas.height = 540;
		canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
		const line = document.createElement("div");
		line.setAttribute("data-line", "1");
		line.style.cssText = "position:absolute;left:8%;right:8%;top:42%;color:#f4f4f4;font:700 42px Consolas,monospace;letter-spacing:2px;text-shadow:0 0 12px rgba(230,0,122,0.35);white-space:pre;";
		root.appendChild(canvas);
		root.appendChild(line);
		document.body.appendChild(root);
		this.root = root;
		this.canvas = canvas;
	},

	dropCut() {
		try { this.root?.remove?.(); } catch (error) {}
		this.root = null;
		this.canvas = null;
	},

	glitch() {
		const canvas = this.canvas;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		const w = canvas.width;
		const h = canvas.height;
		ctx.fillStyle = "#050505";
		ctx.fillRect(0, 0, w, h);
		ctx.globalAlpha = 0.18;
		ctx.fillStyle = "#f4f4f4";
		const rows = 2;
		for (let i = 0; i < rows; i++) {
			const y = Math.random() * h;
			ctx.fillRect(0, y, w, 2);
		}
		ctx.globalAlpha = 0.35;
		ctx.fillStyle = "#9ad7c8";
		ctx.font = "16px Consolas,monospace";
		for (let i = 0; i < 6; i++) {
			const bit = Math.random() > 0.5 ? "1" : "0";
			ctx.fillText(bit, Math.random() * w, Math.random() * h);
		}
		ctx.globalAlpha = 1;
	},

	showTimer() {
		if (this.timer && this.bar) {
			try { this.timer.remove(); } catch (error) {}
			this.timer = null;
			this.digits = null;
			this.bar = null;
		}
		if (this.timer) {
			this.timer.style.display = "block";
			this.paintTimer();
			this.placeTimer();
			return;
		}
		const timer = document.createElement("div");
		timer.id = "norm-final-timer";
		timer.style.cssText = "position:fixed;z-index:80;pointer-events:none;display:block;background:none;border:0;padding:0;margin:0;font-family:Impact,Arial Black,sans-serif;font-size:64px;line-height:1;letter-spacing:2px;color:#fff;text-shadow:3px 3px 0 #111;";
		document.body.appendChild(timer);
		this.timer = timer;
		this.digits = timer;
		this.bar = null;
		this.paintTimer();
		this.placeTimer();
	},

	placeTimer() {
		const timer = this.timer;
		if (!timer || timer.style.display === "none") return;
		const canvas = globalThis.CrtManager?.canvas?.() || document.querySelector("canvas");
		const rect = canvas?.getBoundingClientRect?.();
		const left = rect && rect.width > 0 ? rect.left : 0;
		const top = rect && rect.height > 0 ? rect.top : 0;
		timer.style.left = (left + 28) + "px";
		timer.style.top = (top + 18) + "px";
		timer.style.transform = "none";
	},

	hideTimer() {
		if (this.timer) this.timer.style.display = "none";
		if (this.tools) this.tools.style.display = "none";
	},

	dropHud() {
		try { this.timer?.remove?.(); } catch (error) {}
		try { this.tools?.remove?.(); } catch (error) {}
		try { this.code?.remove?.(); } catch (error) {}
		this.timer = null;
		this.digits = null;
		this.bar = null;
		this.tools = null;
		this.code = null;
		this.slots = [];
	},

	paintTools() {
		const name = this.runtime?.layout?.name || "";
		const list = this.toolsFor(name);
		const text = list.join("\n");
		if (!text) {
			if (this.tools) this.tools.style.display = "none";
			return;
		}
		if (!this.tools) {
			const tools = document.createElement("div");
			tools.id = "norm-final-tools";
			tools.style.cssText = "position:fixed;z-index:80;pointer-events:none;display:block;background:none;border:0;padding:0;margin:0;font-family:Consolas,monospace;font-size:18px;line-height:1.35;color:#fff;text-shadow:2px 2px 0 #111;white-space:pre;";
			document.body.appendChild(tools);
			this.tools = tools;
		}
		if (this.tools.textContent !== text) this.tools.textContent = text;
		this.tools.style.display = "block";
		const timer = this.timer;
		const box = timer?.getBoundingClientRect?.();
		const canvas = globalThis.CrtManager?.canvas?.() || document.querySelector("canvas");
		const rect = canvas?.getBoundingClientRect?.();
		const left = box && box.width > 0 ? box.right + 16 : (rect?.left || 0) + 28;
		const top = box && box.height > 0 ? box.top + 8 : (rect?.top || 0) + 18;
		this.tools.style.left = left + "px";
		this.tools.style.top = top + "px";
	},

	toolsFor(name) {
		const list = [];
		const runtime = this.runtime;
		try {
			const boxes = runtime?.objects?.Box?.getAllInstances?.() || [];
			for (let i = 0; i < boxes.length; i++) {
				const box = boxes[i];
				if (!box || box.destroyed) continue;
				const drag = box.behaviors?.["Перетаскивание"] || box.behaviors?.["DragDrop"];
				if (drag) {
					//list.push("перетаскивание коробок");
					break;
				}
			}
		} catch (error) {}
		const gravity = globalThis.GravityManager;
		if (gravity?.active && gravity.flipPlayer && gravity.layoutName === name) {
			//list.push("гравитация");
		}
		if (globalThis.GlassesManager?.covers?.(name)) {
			//list.push("розовые очки");
		}
		return list;
	},

	paintTimer() {
		if (!this.digits) return;
		const left = Math.max(0, this.remaining);
		const m = Math.floor(left / 60);
		const s = Math.floor(left % 60);
		const ms = Math.floor((left * 1000) % 1000);
		const milli = ms < 10 ? "00" + ms : ms < 100 ? "0" + ms : String(ms);
		this.digits.textContent = m + ":" + (s < 10 ? "0" : "") + s + "." + milli;
		const warn = left <= 20;
		this.digits.style.color = warn && Math.floor(left * 4) % 2 === 0 ? "#e6007a" : "#fff";
	},

	showCode() {
		if (this.code) {
			this.code.style.display = "block";
			return;
		}
		const host = document.createElement("div");
		host.id = "norm-final-code";
		host.style.cssText = "position:fixed;inset:0;z-index:31;pointer-events:none;overflow:hidden;";
		const spots = [
			[4, 12],
			[4, 58],
			[70, 16],
			[68, 62]
		];
		this.slots = [];
		for (let i = 0; i < spots.length; i++) {
			const el = document.createElement("div");
			el.style.cssText = "position:absolute;left:" + spots[i][0] + "%;top:" + spots[i][1] + "%;width:26%;color:#d7ffe8;font:16px Consolas,monospace;line-height:1.35;text-shadow:0 0 8px #063;opacity:0.9;white-space:pre-wrap;";
			host.appendChild(el);
			this.slots.push({
				el,
				text: this.fragments[i % this.fragments.length],
				n: 0,
				wait: 0,
				index: i
			});
		}
		document.body.appendChild(host);
		this.code = host;
	},

	hideCode() {
		if (this.code) this.code.style.display = "none";
	},

	typeCode(dt) {
		if (!this.code || this.code.style.display === "none") return;
		for (let i = 0; i < this.slots.length; i++) {
			const slot = this.slots[i];
			if (slot.n >= slot.text.length) {
				slot.wait += dt;
				if (slot.wait < 1.1) continue;
				slot.index = (slot.index + this.slots.length) % this.fragments.length;
				slot.text = this.fragments[slot.index];
				slot.n = 0;
				slot.wait = 0;
				slot.el.textContent = "";
				continue;
			}
			slot.n += dt * 22;
			slot.el.textContent = slot.text.slice(0, Math.floor(slot.n));
		}
	},

	shake(dt) {
		const runtime = this.runtime;
		const layer = runtime?.layout?.getLayer?.(0);
		if (!layer || typeof layer.scrollX !== "number") return;
		this.rumble += dt;
		const burst = this.rumble % 4.5 < 0.18 ? 9 : 3;
		const nx = (Math.random() - 0.5) * burst;
		const ny = (Math.random() - 0.5) * burst;
		this.shift(layer, nx, ny);
	},

	shift(layer, nx, ny) {
		this.shakeLayer = layer;
		const dx = nx - this.ox;
		const dy = ny - this.oy;
		this.ox = nx;
		this.oy = ny;
		if (typeof layer.scrollTo === "function") {
			layer.scrollTo(layer.scrollX + dx, layer.scrollY + dy);
			return;
		}
		layer.scrollX += dx;
		layer.scrollY += dy;
	},

	clearShake() {
		const layer = this.shakeLayer;
		const ox = this.ox;
		const oy = this.oy;
		this.shakeLayer = null;
		this.ox = 0;
		this.oy = 0;
		if (!layer || (!ox && !oy)) return;
		try {
			if (typeof layer.scrollTo === "function") layer.scrollTo(layer.scrollX - ox, layer.scrollY - oy);
			else {
				layer.scrollX -= ox;
				layer.scrollY -= oy;
			}
		} catch (error) {}
	}
};
