// Optional Lovelace section for Home Assistant 2026.12.
const name = "plant-monitor";
const entityRoles = [
  "soil_moisture",
  "dry_below",
  "clear_at",
  "watering_needed",
  "status",
];

function sourceSensor(hass, entityId) {
  return hass.states[entityId]?.attributes.moisture_sensor;
}

function plantArea(hass, deviceId, entities) {
  const deviceArea = hass.devices[deviceId]?.area_id;
  if (deviceArea && hass.areas[deviceArea]) {
    return deviceArea;
  }
  const sourceId = sourceSensor(hass, entities.status) ??
    sourceSensor(hass, entities.watering_needed);
  const source = hass.entities[sourceId];
  const sourceArea = source?.area_id ?? hass.devices[source?.device_id]?.area_id;
  return hass.areas[sourceArea] ? sourceArea : undefined;
}

class PlantMonitorSection extends HTMLElement {
  static shouldRegenerate(_config, oldHass, hass) {
    if (oldHass.entities !== hass.entities || oldHass.devices !== hass.devices ||
        oldHass.areas !== hass.areas || oldHass.language !== hass.language) {
      return true;
    }
    if (oldHass.states === hass.states) {
      return false;
    }
    return Object.values(hass.entities).some(({ platform, translation_key, entity_id }) =>
      platform === "plant_monitor" &&
      (translation_key === "status" || translation_key === "watering_needed") &&
      sourceSensor(oldHass, entity_id) !== sourceSensor(hass, entity_id)
    );
  }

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
    const groups = new Map();
    for (const [deviceId, entities] of plants) {
      const area = plantArea(hass, deviceId, entities);
      if (!groups.has(area)) {
        groups.set(area, []);
      }
      groups.get(area).push([deviceId, entities]);
    }
    const byName = (left, right) => left.localeCompare(right, hass.language);
    const roomName = (area) => hass.areas[area]?.name ??
      (german ? "Ohne Raum" : "No room assigned");
    const cards = [...groups.entries()]
      .sort(([left], [right]) => left === undefined ? 1 :
        right === undefined ? -1 : byName(roomName(left), roomName(right)))
      .flatMap(([area, members]) => [
        {
          type: "markdown",
          text_only: true,
          content: "# " + roomName(area).replace(/[&<>{}\x60*_~!\[\]\\]/g,
            (character) => `&#${character.charCodeAt(0)};`),
          grid_options: { columns: "full", rows: "auto" },
        },
        ...members
          .sort(([left], [right]) => byName(plantName(left), plantName(right)))
          .map(([deviceId, entities]) => {
            const value = (role) => entities[role]
              ? `{{ states(${JSON.stringify(entities[role])}, rounded=true) ~ "%" if has_value(${JSON.stringify(entities[role])}) else '—' }}`
              : "—";
            const state = (role) => `states(${JSON.stringify(entities[role] || "")})`;
            const watering = german ? "Giessen nötig" : "Needs watering";
            const good = german ? "Kein Giessen nötig" : "No watering needed";
            const invalid = german ? "Messwert ungültig" : "Invalid reading";
            const unavailable = german ? "Sensor nicht verfügbar" : "Sensor unavailable";
            const content = `{% set watering = ${state("watering_needed")} %}
{% set status = ${state("status")} %}
{% set invalid = status == 'invalid' %}
{% set unavailable = status == 'unavailable' or ${state("soil_moisture")} in ('unavailable', 'unknown') %}
{% if watering == 'on' %}
<font color="#f44336"><ha-icon icon="mdi:watering-can"></ha-icon></font> **${watering}**
{% elif watering == 'off' and not (invalid or unavailable) %}
<font color="#4caf50"><ha-icon icon="mdi:leaf"></ha-icon></font> **${good}**
{% endif %}
{% if invalid or unavailable %}
<font color="#ffb74d"><ha-icon icon="mdi:alert-circle-outline"></ha-icon></font> {{ '${invalid}' if invalid else '${unavailable}' }}
{% endif %}

## ${value("soil_moisture")}

${german ? "Giessen unter" : "Water below"} ${value("dry_below")} · ${german ? "Alarm aus ab" : "Recover at"} ${value("clear_at")}${entities.soil_moisture ? "\n\n**" + (german ? "7-Tage-Verlauf" : "7-day history") + "**" : ""}`;
            const plantCards = [{
              type: "markdown",
              title: plantName(deviceId),
              content,
            }];

            if (entities.soil_moisture) {
              plantCards.push({
                type: "statistics-graph",
                entities: [entities.soil_moisture],
                chart_type: "line",
                days_to_show: 7,
                period: "hour",
                stat_types: ["mean"],
                fit_y_data: true,
                hide_legend: true,
              });
            }

            return {
              type: "vertical-stack",
              cards: plantCards,
              grid_options: { columns: 12, rows: "auto" },
            };
          }),
      ]);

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
