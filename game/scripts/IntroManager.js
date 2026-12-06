globalThis.IntroManager = {
	playing: false,
	runtime: null,
	player: null,
	lines: [
		"project #(@*#R*",
		"name of program participant #*:(\"#;",
		"age ?(*:#",
		"experiment start"
	],
	counts: ["10", "9", "8", "7", "6", "5", "4", "3", "2", "1", "START"],
	fonts: [
		"Georgia",
		"Consolas",
		"Impact",
		"Courier New",
		"Palatino Linotype",
		"Verdana",
		"Tahoma",
		"Segoe UI",
		"Times New Roman",
		"Arial Black",
		"Correction Brush"
	],
	phase: "approach",
	elapsed: 0,
	line: 0,
	chars: 0,
	wait: 0,
	count: 0,
	beat: 0,
	texts: [],
	homeW: 1,
	homeH: 1,
	fromX: 0,
	fromY: 0,
	centerX: 960,
	centerY: 540,
	audio: null,

	bind(runtime) {
		if (this.bound || !runtime) return;
		this.bound = true;
		this.runtime = runtime;
		runtime.addEventListener("tick", () => {
			if (!this.playing || globalThis.PauseManager?.paused) return;
			this.step(Math.min(runtime.dt || 0, 0.05));
		});
	},

	release() {
		this.playing = false;
		this.player = null;
		this.texts = [];
		this.phase = "approach";
	},

	smooth(t) {
		const x = Math.min(1, Math.max(0, t));
		return x * x * (3 - 2 * x);
	},

	play(runtime) {
		if (this.playing || !runtime) return;
		const player = runtime.objects?.Player?.getFirstInstance?.();
		if (!player) {
			globalThis.MenuManager?.go?.("Level1");
			return;
		}
		this.runtime = runtime;
		this.player = player;
		this.playing = true;
		this.phase = "approach";
		this.elapsed = 0;
		this.line = 0;
		this.chars = 0;
		this.wait = 0;
		this.count = 0;
		this.beat = 0;
		this.texts = [];
		this.homeW = player.width || 64;
		this.homeH = player.height || 74;
		this.fromX = player.x;
		this.fromY = player.y;
		this.centerX = (runtime.layout?.width || 1920) / 2;
		this.centerY = (runtime.layout?.height || 1080) / 2;
		this.arm(player);
		this.hideMenu();
		this.heard = 0;
		globalThis.MusicManager?.fadeOut?.(20);
	},

	arm(player) {
		try {
			if (typeof player.setAnimation === "function") player.setAnimation("around", "beginning");
			else player.animationName = "around";
		} catch (error) {}
		try {
			if (typeof player.startAnimation === "function") player.startAnimation("beginning");
		} catch (error) {}
	},

	hideMenu() {
		const items = globalThis.MenuManager?.items || [];
		for (let i = 0; i < items.length; i++) {
			const inst = items[i]?.inst;
			if (!inst || inst === this.player) continue;
			try { inst.isVisible = false; } catch (error) {}
			try { inst.opacity = 0; } catch (error) {}
		}
	},

	layerIndex() {
		const layer = this.player?.layer || this.runtime?.layout?.getLayer?.(0);
		return typeof layer?.index === "number" ? layer.index : 0;
	},

	makeText(text, x, y, width, height, size, font) {
		const type = this.runtime?.objects?.["Текст"];
		if (!type) return null;
		let inst = null;
		try {
			inst = type.createInstance(this.layerIndex(), x, y);
		} catch (error) {
			return null;
		}
		if (!inst) return null;
		try { inst.width = width; } catch (error) {}
		try { inst.height = height; } catch (error) {}
		try { inst.text = text; } catch (error) {}
		try { inst.fontFace = font; } catch (error) {}
		try { inst.sizePt = size; } catch (error) {}
		try { inst.fontColor = [0.9, 0.9, 0.86]; } catch (error) {}
		try { inst.horizontalAlign = "left"; } catch (error) {}
		try { inst.verticalAlign = "center"; } catch (error) {}
		try { inst.isVisible = true; } catch (error) {}
		try { inst.opacity = 1; } catch (error) {}
		try { inst.moveToTop?.(); } catch (error) {}
		this.texts.push(inst);
		return inst;
	},

	async clip(file, volume) {
		const runtime = this.runtime;
		if (!runtime?.assets) return;
		let url = null;
		try {
			url = await Promise.resolve(runtime.assets.getMediaFileUrl(file));
		} catch (error) {
			return;
		}
		if (!url) return;
		const audio = new Audio(url);
		audio.volume = Math.min(1, Math.max(0, (globalThis.SoundManager?.masterVolume ?? 1) * volume));
		try { await audio.play(); } catch (error) {}
	},

	peek() {
		this.clip("peek.webm", 0.85);
	},

	typeClick() {
		const volume = (globalThis.SoundManager?.masterVolume ?? 1) * 0.16;
		if (volume <= 0) return;
		try {
			const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
			if (!Ctx) return;
			if (!this.audio) this.audio = new Ctx();
			const ctx = this.audio;
			if (ctx.state === "suspended") ctx.resume();
			const now = ctx.currentTime;
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = "square";
			osc.frequency.value = 180 + Math.random() * 70;
			gain.gain.setValueAtTime(volume, now);
			gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
			osc.connect(gain);
			gain.connect(ctx.destination);
			osc.start(now);
			osc.stop(now + 0.03);
		} catch (error) {}
	},

	drop(inst) {
		if (!inst) return;
		const index = this.texts.indexOf(inst);
		if (index >= 0) this.texts.splice(index, 1);
		try { inst.destroy(); } catch (error) {}
	},

	placePlayer(t) {
		const player = this.player;
		if (!player || player.destroyed) return;
		const blend = this.smooth(t);
		try {
			player.x = this.fromX + (this.centerX - this.fromX) * blend;
			player.y = this.fromY + (this.centerY - this.fromY) * blend;
		} catch (error) {}
	},

	shrink(t) {
		const player = this.player;
		if (!player || player.destroyed) return;
		const scale = 1 - this.smooth(t) * 0.78;
		try {
			player.width = this.homeW * scale;
			player.height = this.homeH * scale;
		} catch (error) {}
		try {
			player.x = this.centerX;
			player.y = this.centerY;
		} catch (error) {}
	},

	depth(t) {
		const player = this.player;
		const blend = this.smooth(t);
		if (player && !player.destroyed) {
			try { player.zElevation = -30 + blend * 90; } catch (error) {}
			if (blend > 0.42 && !this.front) {
				this.front = true;
				try { player.moveToTop?.(); } catch (error) {}
			}
		}
		for (let i = 0; i < this.texts.length; i++) {
			const inst = this.texts[i];
			if (!inst || inst.destroyed || inst === this.current) continue;
			try { inst.zElevation = 40 - blend * 70; } catch (error) {}
			try { inst.opacity = 1 - blend * 0.72; } catch (error) {}
		}
	},

	typeLine(dt) {
		if (this.wait > 0) {
			this.wait -= dt;
			return;
		}
		if (this.line >= this.lines.length) {
			this.phase = "count";
			this.elapsed = 0;
			this.beat = 0;
			this.count = 0;
			this.front = false;
			return;
		}
		const full = this.lines[this.line];
		this.chars += dt * 14;
		const count = Math.min(full.length, Math.floor(this.chars));
		if (count > this.heard) {
			this.heard = count;
			this.typeClick();
		}
		const shown = full.slice(0, count);
		if (!this.row || this.row.destroyed) {
			this.row = this.makeText(shown, 150, 168 + this.line * 64, 1100, 56, 30, "Consolas");
		} else {
			try { this.row.text = shown; } catch (error) {}
		}
		if (count < full.length) return;
		this.line += 1;
		this.chars = 0;
		this.heard = 0;
		this.wait = 0.85;
		this.row = null;
	},

	tickCount(dt) {
		const beat = 1.25;
		if (this.count >= this.counts.length) {
			this.finish();
			return;
		}
		if (this.beat <= 0) {
			this.drop(this.current);
			this.current = null;
			const label = this.counts[this.count];
			const font = this.fonts[this.count] || "Georgia";
			const width = 720;
			const inst = this.makeText(label, this.centerX - width / 2, this.centerY - 110, width, 220, 54, font);
			if (inst) {
				try { inst.horizontalAlign = "center"; } catch (error) {}
				this.current = inst;
			}
			this.peek();
			this.beat = beat;
		}
		this.beat -= dt;
		const t = 1 - Math.max(0, this.beat) / beat;
		const inst = this.current;
		if (inst && !inst.destroyed) {
			const size = 54 + this.smooth(t) * (this.count === this.counts.length - 1 ? 110 : 78);
			try { inst.sizePt = size; } catch (error) {}
			try { inst.opacity = 1; } catch (error) {}
		}
		const shrinkT = (this.count + Math.min(1, 1 - Math.max(0, this.beat) / beat)) / this.counts.length;
		this.shrink(shrinkT);
		this.depth(shrinkT);
		if (this.beat > 0) return;
		this.count += 1;
		this.beat = 0;
	},

	finish() {
		const runtime = this.runtime;
		const player = this.player;
		this.playing = false;
		if (runtime && player && !player.destroyed) {
			globalThis.TransitionManager?.start(runtime, player, "Level1");
			return;
		}
		globalThis.MenuManager?.go?.("Level1");
	},

	step(dt) {
		if (!this.playing) return;
		if (this.runtime?.layout?.name !== "Menu") {
			this.release();
			return;
		}
		if (this.phase === "approach") {
			this.elapsed += dt;
			this.placePlayer(this.elapsed / 1.9);
			if (this.elapsed < 1.9) return;
			this.placePlayer(1);
			this.phase = "type";
			this.elapsed = 0;
			return;
		}
		if (this.phase === "type") {
			this.typeLine(dt);
			return;
		}
		if (this.phase === "count") this.tickCount(dt);
	}
};
