"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MAX_SECONDS = 180;

/** Records a voice note. `finish` resolves with the file, `cancel` throws the audio away. */
export function useRecorder() {
  const recorder = useRef<MediaRecorder | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const recording = seconds !== null;

  const release = useCallback(() => {
    recorder.current?.stream.getTracks().forEach((track) => track.stop());
    recorder.current = null;
    setSeconds(null);
  }, []);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((s) => (s === null ? s : Math.min(s + 1, MAX_SECONDS))), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  // Never leave the microphone on after the pane is gone.
  useEffect(() => release, [release]);

  const start = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recorder.current = new MediaRecorder(stream);
    recorder.current.start();
    setSeconds(0);
  }, []);

  const finish = useCallback(async (): Promise<File | null> => {
    const active = recorder.current;
    if (!active) return null;
    const audio = await new Promise<Blob>((resolve) => {
      active.addEventListener("dataavailable", ({ data }) => resolve(data), { once: true });
      active.stop();
    });
    release();
    const extension = audio.type.includes("mp4") ? "m4a" : "webm";
    return audio.size > 0 ? new File([audio], `voice-note.${extension}`, { type: audio.type }) : null;
  }, [release]);

  return { recording, seconds: seconds ?? 0, full: seconds === MAX_SECONDS, start, finish, cancel: release };
}
