"use client";

import { useState, useEffect, useCallback, useRef } from "react";

export interface MediaDeviceGroup {
  audioInputs: MediaDeviceInfo[];
  videoInputs: MediaDeviceInfo[];
  audioOutputs: MediaDeviceInfo[];
}

export function useMediaDevices() {
  const [devices, setDevices] = useState<MediaDeviceGroup>({
    audioInputs: [],
    videoInputs: [],
    audioOutputs: [],
  });
  const [hasPermission, setHasPermission] = useState<boolean>(false);
  const isRefreshingRef = useRef<boolean>(false);

  const refreshDevices = useCallback(async (requestPermissionIfEmpty = false) => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    if (isRefreshingRef.current) return;
    isRefreshingRef.current = true;

    try {
      let list = await navigator.mediaDevices.enumerateDevices();

      // Only request a momentary stream when explicitly requested by user action,
      // avoiding concurrent getUserMedia conflicts on iPadOS/iOS WebKit during room join.
      const hasEmptyLabels = list.some((d) => d.kind !== "audiooutput" && !d.label);
      if (requestPermissionIfEmpty && hasEmptyLabels && typeof navigator.mediaDevices.getUserMedia === "function") {
        try {
          const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
          tempStream.getTracks().forEach((t) => t.stop());
          list = await navigator.mediaDevices.enumerateDevices();
          setHasPermission(true);
        } catch {
          try {
            const tempAudio = await navigator.mediaDevices.getUserMedia({ audio: true });
            tempAudio.getTracks().forEach((t) => t.stop());
            list = await navigator.mediaDevices.enumerateDevices();
            setHasPermission(true);
          } catch {
            // User denied or dismissed prompt; continue with available devices
          }
        }
      } else if (list.some((d) => d.label)) {
        setHasPermission(true);
      }

      setDevices({
        audioInputs: list.filter((d) => d.kind === "audioinput"),
        videoInputs: list.filter((d) => d.kind === "videoinput"),
        audioOutputs: list.filter((d) => d.kind === "audiooutput"),
      });
    } catch (err) {
      console.warn("Media device enumeration error:", err);
    } finally {
      isRefreshingRef.current = false;
    }
  }, []);

  useEffect(() => {
    refreshDevices(false);
    if (typeof navigator !== "undefined" && navigator.mediaDevices) {
      const onDeviceChange = () => refreshDevices(false);
      navigator.mediaDevices.addEventListener("devicechange", onDeviceChange);
      return () => {
        navigator.mediaDevices.removeEventListener("devicechange", onDeviceChange);
      };
    }
  }, [refreshDevices]);

  return {
    ...devices,
    hasPermission,
    refreshDevices,
  };
}
