import { useCallback, useEffect, useState } from "react";
import { getOnboarding, type Onboarding } from "../api";

const EVENT = "rh-onboarding-changed";
export const onboardingChanged = () => window.dispatchEvent(new Event(EVENT));

/** Set-up progress for the "Finish setting up" banner (four steps: details, grades, helper, classes). */
export function useOnboarding() {
  const [state, setState] = useState<Onboarding | null>(null);
  const load = useCallback(() => {
    getOnboarding().then(setState, () => undefined);
  }, []);
  useEffect(() => {
    load();
    window.addEventListener(EVENT, load);
    return () => window.removeEventListener(EVENT, load);
  }, [load]);
  return { onboarding: state, reload: load };
}
