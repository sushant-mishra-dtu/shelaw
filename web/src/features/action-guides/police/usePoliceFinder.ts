"use client";

import { useCallback, useEffect, useState } from "react";
import { onLock, onPanic } from "@/features/safety/crypto";

export const MAX_LOCALITY_LENGTH = 120;

export interface PoliceEnvironment {
  onLock(listener: () => void): () => void;
  onPanic(listener: () => void | Promise<void>): () => void;
}

export const defaultPoliceEnvironment: PoliceEnvironment = { onLock, onPanic };

export function usePoliceFinder(environment: PoliceEnvironment = defaultPoliceEnvironment) {
  const [stateUtId, setStateUtId] = useState("");
  const [locality, setLocality] = useState("");

  const setLocalityValue = useCallback((value: string) => {
    setLocality(value.slice(0, MAX_LOCALITY_LENGTH));
  }, []);

  const clearLocation = useCallback(() => {
    setStateUtId("");
    setLocality("");
  }, []);

  useEffect(() => {
    const unregisterLock = environment.onLock(clearLocation);
    const unregisterPanic = environment.onPanic(clearLocation);
    return () => {
      unregisterLock();
      unregisterPanic();
    };
  }, [clearLocation, environment]);

  return {
    stateUtId,
    locality,
    setStateUtId,
    setLocality: setLocalityValue,
    clearLocation,
  };
}
