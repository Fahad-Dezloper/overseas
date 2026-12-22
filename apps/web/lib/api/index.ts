import { DATA_SOURCE } from "../config";
import { liveApi } from "./live";
import { mockApi } from "./mock";
import type { Api } from "./types";

export const api: Api = DATA_SOURCE === "mock" ? mockApi : liveApi;
export * from "./types";
export { ApiError } from "./live";
