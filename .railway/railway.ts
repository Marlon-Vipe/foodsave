import { defineRailway, github, preserve, project, service, volume } from "railway/iac";

// Servicio único: SQLite usa un volumen persistente, no réplicas compartidas.
export default defineRailway(() => {
  const data = volume("foodsave-data", { region: "us-west2", sizeMB: 1024 });
  const web = service("foodsave-web", {
    source: github("Marlon-Vipe/foodsave", { branch: "main" }),
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    start: "node container-start.mjs",
    healthcheck: "/health/ready",
    healthcheckTimeout: 120,
    replicas: { "us-west2": 1 },
    deploy: { restartPolicyType: "ON_FAILURE", restartPolicyMaxRetries: 5, sleepApplication: false },
    env: {
      NODE_ENV: "production", APP_ENV: "production", HOST: "0.0.0.0", PORT: "3000",
      DATABASE_PATH: "/data/app.sqlite", REGISTRATION_ENABLED: "false", LOG_LEVEL: "info",
      SHUTDOWN_TIMEOUT_MS: "10000", RAILWAY_DEPLOYMENT_OVERLAP_SECONDS: "0",
      ADMIN_EMAIL: preserve(), ADMIN_PASSWORD: preserve(),
    },
    volumeMounts: { "/data": data },
  });
  return project("FoodSave", { resources: [web, data] });
});
