import "./PlayerManager.js";
import "./BoxManager.js";
import "./FrameManager.js";
import "./FakeBoxManager.js";
import "./MusicManager.js";
import "./SoundManager.js";
import "./TransitionManager.js";
import "./GravityManager.js";
import "./GameOverManager.js";
import "./FallManager.js";
import "./EffectManager.js";
import "./SpikeManager.js";
import "./ButtonManager.js";
import "./PuzzleManager.js";
import "./CrushManager.js";
import "./MenuManager.js";
import "./PauseManager.js";
import "./RestartManager.js";
import "./GlassesManager.js";
import "./BallManager.js";
import "./EyeManager.js";
import "./HandsManager.js";
import "./MouthManager.js";
import "./BackdropManager.js";
import "./RainManager.js";
import "./VeilManager.js";
import "./WindowManager.js";
import "./CrtManager.js";

globalThis.RuntimeLoop = {
	tick: null,

	set(tick) {
		this.tick = tick;
	},

	bind(runtime) {
		if (this.bound) return;
		this.bound = true;
		runtime.addEventListener("tick", () => {
			if (globalThis.PauseManager?.paused) {
				globalThis.PauseManager.tick();
				return;
			}
			const tick = this.tick;
			if (tick) tick();
		});
	}
};

runOnStartup(runtime => {
	runtime.addEventListener("beforeprojectstart", () => {
		globalThis.MenuManager.loadSettings();
		globalThis.MusicManager.initialize(runtime);
		globalThis.SoundManager.initialize(runtime);
		globalThis.GameOverManager.initialize(runtime);
		globalThis.TransitionManager.bind(runtime);
		globalThis.EffectManager.bind(runtime);
		globalThis.RuntimeLoop.bind(runtime);
		globalThis.MenuManager.bind(runtime);
		globalThis.PauseManager.bind(runtime);
		globalThis.RestartManager.bind(runtime);
		globalThis.BackdropManager.bind(runtime);
		globalThis.RainManager.bind(runtime);
		globalThis.VeilManager.bind(runtime);
		globalThis.WindowManager.bind(runtime);
		globalThis.CrtManager.bind(runtime);

		runtime.addEventListener("beforelayoutstart", () => {
			if (globalThis.TransitionManager?.pendingEntry) globalThis.TransitionManager.holdBlack();
			globalThis.MenuManager.dismiss();
			globalThis.PauseManager.close();
			globalThis.RuntimeLoop.tick = null;
			globalThis.GravityManager.release();
			globalThis.EffectManager.release();
			globalThis.SpikeManager.release();
			globalThis.ButtonManager.release();
			globalThis.PuzzleManager.release();
			globalThis.BoxManager.reset();
			if (globalThis.CrushManager) globalThis.CrushManager.active = true;
			globalThis.FakeBoxManager.reset();
			globalThis.GlassesManager.release();
			globalThis.BallManager.release();
			globalThis.EyeManager.release();
			globalThis.HandsManager.release();
			globalThis.MouthManager.release();
			globalThis.BackdropManager.clear();
			globalThis.RainManager.release();
			globalThis.VeilManager.release();
			globalThis.WindowManager.release();
		});
	});
});