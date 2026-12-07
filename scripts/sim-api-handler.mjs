import handler from "../api/status.ts";

const res = {
  statusCode: 0,
  headers: {},
  body: "",
  setHeader(k, v) {
    this.headers[k] = v;
  },
  end(b) {
    this.body = b ?? "";
  },
};
await handler({ method: "GET" }, res);
const j = JSON.parse(res.body);
console.log(
  JSON.stringify(
    {
      statusCode: res.statusCode,
      simulationLabel: j.simulationLabel,
      mode: j.mode,
      positions: j.openPositions?.length,
      equity: j.equityUsd,
      realTradingAllowed: j.realTradingAllowed,
      hasNote: Boolean(j.simulationNote),
    },
    null,
    2,
  ),
);
if (res.statusCode !== 200 || j.simulationLabel !== "paper simulation") {
  console.error(res.body);
  process.exit(1);
}
