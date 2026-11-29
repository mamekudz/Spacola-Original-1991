"use strict";

class FlightAudio {
    constructor() {
        this.enabled = true;
        this.voices = new Set();
        this.generation = 0;
        if (location.protocol !== "file:") {
            this.runtime = import("./generated/audio/runtime/Sounds.mjs").then(({ default: sounds }) => {
                this.sounds = sounds;
                return sounds;
            }).catch(() => null);
        }
    }

    Unlock() {
        if (!this.enabled) return;
        const AudioDevice = window.AudioContext || window.webkitAudioContext;
        if (AudioDevice) {
            this.engineContext ??= this.sounds?.AUDIOCONTEXT ?? new AudioDevice();
            if (this.engineContext.state !== "running") this.engineContext.resume().catch(console.warn);
        }
        if (!this.runtime) return;
        const resume = sounds => sounds?.AUDIOCONTEXT?.resume().catch(console.warn);
        if (this.sounds) resume(this.sounds);
        else this.runtime.then(resume);
        this.ready ??= this.runtime.then(async sounds => {
            if (!sounds?.AUDIOCONTEXT) return null;
            const get = async ext => {
                const response = await fetch("dev/generated/audio/effects." + ext);
                if (!response.ok) throw new Error("Sound atlas HTTP " + response.status);
                return ext === "json" ? response.json() : response.arrayBuffer();
            };
            const [index, buffer] = await Promise.all([get("json"), get("wav").then(data => sounds.AUDIOCONTEXT.decodeAudioData(data))]);
            for (const [name, info] of Object.entries(index.sounds)) sounds.sounds[name] = { buffer, info };
            return sounds;
        }).catch(error => {
            console.warn(error);
            this.ready = null;
            return null;
        });
    }

    async Play(name) {
        if (!this.enabled) return;
        const generation = this.generation;
        const sounds = await this.ready;
        if (!this.enabled || generation !== this.generation) return;
        let voice;
        if (sounds) voice = sounds.play(name, 1);
        else {
            voice = new Audio("dev/media/sounds/" + name + ".wav");
            voice.play().catch(error => { this.voices.delete(voice); console.warn(error); });
        }
        if (voice) {
            this.voices.add(voice);
            voice.addEventListener("ended", () => this.voices.delete(voice), { once: true });
        }
    }

    Engine(on) {
        if (this.engine && on) return;
        if (this.engine) {
            if (this.engine.pause) this.engine.pause();
            else this.engine.stop();
            this.engine = null;
        }
        if (!on || !this.enabled) return;
        if (this.engineContext) {
            // Hold each YM output level until the next timer interrupt. Upsampling
            // before browser playback preserves these steps and the ST output rolloff.
            const oversample = 8;
            if (!this.engineBuffer) {
                const pcm = atob(ENGINE_SAMPLE.pcm);
                const buffer = this.engineContext.createBuffer(1, pcm.length * oversample, ENGINE_SAMPLE.rate * oversample);
                const data = buffer.getChannelData(0);
                const alpha = 1 - Math.exp(-2 * Math.PI * 4895 / buffer.sampleRate);
                let level = 0;
                for (let i = 0; i < pcm.length; i++) {
                    const target = ENGINE_SAMPLE.levels[pcm.charCodeAt(i)] / 32768;
                    for (let j = 0; j < oversample; j++) {
                        level += alpha * (target - level);
                        data[i * oversample + j] = level;
                    }
                }
                this.engineBuffer = buffer;
            }
            const source = this.engineContext.createBufferSource();
            source.buffer = this.engineBuffer;
            source.loop = true;
            source.loopStart = ENGINE_SAMPLE.loopStart * oversample / source.buffer.sampleRate;
            source.loopEnd = source.buffer.duration;
            source.connect(this.engineContext.destination);
            source.onended = () => source.disconnect();
            source.start();
            this.engine = source;
        } else {
            const voice = new Audio("dev/media/sounds/SHIPROCK.wav");
            voice.onended = () => {
                if (this.engine !== voice) return;
                voice.currentTime = 2329 / 6269;
                voice.play().catch(console.warn);
            };
            this.engine = voice;
            voice.play().catch(console.warn);
        }
    }

    Stop() {
        this.Engine(false);
        this.generation++;
        for (const voice of this.voices) {
            if (voice.pause) voice.pause();
            else this.sounds.stop(voice, true);
        }
        this.voices.clear();
    }
}
