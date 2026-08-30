export type LogArea =
  | "http"
  | "submit"
  | "process"
  | "image"
  | "map"
  | "social"
  | "heat"
  | "startup";

type LogFields = Record<string, unknown>;

function emit(area: LogArea, message: string, fields?: LogFields): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    area,
    msg: message,
    ...fields,
  });
  console.log(`[citizen-report:${area}] ${line}`);
}

export const logger = {
  http: (message: string, fields?: LogFields) => emit("http", message, fields),
  submit: (message: string, fields?: LogFields) => emit("submit", message, fields),
  process: (message: string, fields?: LogFields) => emit("process", message, fields),
  image: (message: string, fields?: LogFields) => emit("image", message, fields),
  map: (message: string, fields?: LogFields) => emit("map", message, fields),
  social: (message: string, fields?: LogFields) => emit("social", message, fields),
  heat: (message: string, fields?: LogFields) => emit("heat", message, fields),
  startup: (message: string, fields?: LogFields) => emit("startup", message, fields),
};
