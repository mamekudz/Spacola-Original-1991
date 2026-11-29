// Audio settings for Sounds (subset of µLib Config.mjs).

export default class Config {
	static IS_CHROME = typeof navigator !== "undefined" && /Chrome/i.test(navigator.userAgent);

	static ALL_AUDIO_MUTE = true;
	static SOUND_CONTROL_MUTE = false;
	static SOUND_CONTROL_VOL = 1;
	static SOUND_MODAL_MUTE = true;
	static SOUND_MODAL_VOL = 1;
}
