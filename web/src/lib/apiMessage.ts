import { ApiError } from "../api";

/** A teacher-ready sentence for any error from the API. */
export function apiMessage(e: unknown): string {
  return e instanceof ApiError ? e.message : "Something went wrong. Please try again in a moment.";
}
