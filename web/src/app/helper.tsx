import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getSettings, HELPER_COLORS, putSettings, type Settings, type SettingsBody } from "../api";
import { useAuth } from "./auth";
import { useSettings } from "./settings";

// The teacher's helper: a name and a colour (Midnight, Pine, Plum, Cinnamon, Cobalt) chosen in
// set-up, plus how it talks. Wren (the mascot) follows the name and colour everywhere it appears.
// The colours are checked against WCAG and APCA on white and sky in api/tests/test_settings.py.
// Answer style changes wording on the server only: never citations, labels or the verifier.
export const DEFAULT_HELPER = { name: "Wren", color: "midnight", hex: "#0B1033" } as const;

interface Ctx {
  name: string;
  color: string;
  hex: string;
  server: Settings | null;
  /** false while VOICE_INPUT_ENABLED is off: voice controls are hidden, not disabled */
  voice: boolean;
  update: (b: SettingsBody) => Promise<Settings>;
}
const HelperContext = createContext<Ctx>({
  ...DEFAULT_HELPER,
  server: null,
  voice: false,
  update: () => Promise.reject(new Error("no HelperProvider")),
});

const SIZE_IN = { small: "normal", medium: "normal", large: "large", xlarge: "xl" } as const;
const SIZE_OUT = { normal: "medium", large: "large", xl: "xlarge" } as const;

export function HelperProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { settings: local, set } = useSettings();
  const [loaded, setServer] = useState<Settings | null>(null);
  const server = user ? loaded : null; // signed out: back to the defaults
  const synced = useRef<string>("");

  useEffect(() => {
    if (!user) {
      synced.current = "";
      return;
    }
    let live = true;
    getSettings().then(
      (s) => {
        if (!live) return;
        setServer(s);
        set("textSize", SIZE_IN[s.text_size]);
        set("contrast", s.high_contrast ? "high" : "standard");
        set("readAloud", s.read_aloud);
        synced.current = `${SIZE_IN[s.text_size]}|${s.high_contrast}|${s.read_aloud}`;
      },
      () => undefined, // keep the defaults if settings cannot load
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per sign-in
  }, [user]);

  // Display choices made on this device are saved to the account.
  useEffect(() => {
    if (!server || !user) return;
    const key = `${local.textSize}|${local.contrast === "high"}|${local.readAloud}`;
    if (key === synced.current) return;
    synced.current = key;
    putSettings({
      text_size: SIZE_OUT[local.textSize],
      high_contrast: local.contrast === "high",
      read_aloud: local.readAloud,
    }).then(setServer, () => undefined);
  }, [local.textSize, local.contrast, local.readAloud, server, user]);

  const update = useCallback(async (b: SettingsBody) => {
    const s = await putSettings(b);
    setServer(s);
    return s;
  }, []);

  const value = useMemo<Ctx>(() => {
    const key = server?.helper_color ?? DEFAULT_HELPER.color;
    const hex = HELPER_COLORS.find((c) => c.key === key)?.hex ?? DEFAULT_HELPER.hex;
    return {
      name: server?.helper_name ?? DEFAULT_HELPER.name,
      color: key,
      hex,
      server,
      voice: !!server?.voice_available,
      update,
    };
  }, [server, update]);
  return <HelperContext.Provider value={value}>{children}</HelperContext.Provider>;
}

export const useHelper = () => useContext(HelperContext);

/** Wren is never placed on a background of its own colour: only on white or the sky banner. */
export const WREN_BACKGROUNDS = ["#FFFFFF", "#A9DDFF"] as const;
export const wrenBackgroundOk = (hex: string, bg: string) =>
  hex.toUpperCase() !== bg.toUpperCase() && WREN_BACKGROUNDS.includes(bg.toUpperCase() as never);
