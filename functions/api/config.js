import { getConfig, publicSite } from "../_shared/config.js";
import { json } from "../_shared/http.js";

export function onRequestGet({ env }) {
  return json(publicSite(getConfig(env)));
}
