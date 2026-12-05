// Optional Lovelace section for Home Assistant 2026.12.
const name = "plant-monitor";
const entityRoles = [
  "soil_moisture",
  "dry_below",
  "clear_at",
  "watering_needed",
  "status",
];

class PlantMonitorSection extends HTMLElement {
  static registryDependencies = ["entities", "devices"];

  static getStubConfig() {
    return { type: `custom:${name}` };
  }

  static async generate(_config, hass) {
    const plants = new Map();

    for (const entity of Object.values(hass.entities)) {
      if (
        entity.platform !== "plant_monitor" ||
        !entity.device_id ||
        !entityRoles.includes(entity.translation_key)
      ) {
        continue;
      }

      if (!plants.has(entity.device_id)) {
        plants.set(entity.device_id, {});
      }
      plants.get(entity.device_id)[entity.translation_key] = entity.entity_id;
    }

    const plantName = (deviceId) =>
      hass.devices[deviceId]?.name_by_user ??
      hass.devices[deviceId]?.name ??
      "Plant";

    const german = hass.language === "de";
    const cards = [...plants.entries()]
      .sort(([left], [right]) => plantName(left).localeCompare(plantName(right)))
      .map(([deviceId, entities]) => {
        const plantCards = [
          {
            type: "entities",
            title: plantName(deviceId),
            show_header_toggle: false,
            entities: entityRoles
              .filter((role) => entities[role])
              .map((role) => ({
                entity: entities[role],
                name: [{ type: "entity" }],
              })),
          },
        ];

        if (entities.soil_moisture) {
          plantCards.push({
            type: "statistics-graph",
            title: german ? "Bodenfeuchte · 7 Tage" : "Soil moisture · 7 days",
            entities: [entities.soil_moisture],
            chart_type: "line",
            days_to_show: 7,
            period: "hour",
            stat_types: ["mean"],
            min_y_axis: 0,
            max_y_axis: 100,
            hide_legend: true,
          });
        }

        return {
          type: "vertical-stack",
          cards: plantCards,
          grid_options: { columns: 12, rows: "auto" },
        };
      });

    return {
      type: "grid",
      cards: cards.length
        ? cards
        : [{
            type: "markdown",
            content: german
              ? "Keine aktiven Pflanzenentitäten vorhanden."
              : "No enabled Plant Monitor entities.",
          }],
    };
  }
}

const tag = `ll-strategy-section-${name}`;
if (!customElements.get(tag)) {
  customElements.define(tag, PlantMonitorSection);
  window.customStrategies ??= [];
  window.customStrategies.push({
    type: name,
    strategyType: "section",
    name: "Plant Monitor",
    description: "Shows your plants, watering status, and seven-day moisture history.",
  });
}
