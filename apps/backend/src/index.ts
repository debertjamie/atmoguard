import dotenv from "dotenv";
import { createApp } from "./app";
import { startIngestionScheduler } from "./ingestion/openMeteo";

dotenv.config();

const app = createApp();
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Backend server running on port ${PORT}`);
  if (process.env.DISABLE_INGESTION_SCHEDULER !== "1") {
    startIngestionScheduler();
  }
});
