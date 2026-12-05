# Plant Monitor

Plant Monitor tracks soil moisture and watering needs in Home Assistant. It requires Home Assistant **2026.12.0** or later. Existing installations upgrade in place. Plants, sensor mappings, thresholds, devices, entity IDs, and retained watering state carry forward automatically.

## Watering automations

In the automation editor, select **Plant needs watering** under Plant Monitor. The trigger covers all configured plants, including plants added later. A plant triggers once when its moisture drops below its dry threshold and re-arms when the reading reaches its recovery threshold. The first valid reading after startup, reload, or a sensor fault updates the watering status silently.

For example, this automation writes to the Home Assistant logbook. Replace the action with your preferred notification action. Queued mode lets both plants run the action when they become dry close together.

```yaml
alias: Plant needs watering
mode: queued
triggers:
  - trigger: plant_monitor.watering_needed
actions:
  - action: logbook.log
    data:
      name: Plant Monitor
      message: "{{ trigger.plant_name }} needs watering ({{ trigger.moisture }}%)"
```

The trigger also exposes `plant_id` (the stable plant subentry ID), `dry_below`, `clear_at`, `dry_plant_count`, and `dry_plants`. The count and names reflect the retained watering status after the triggering change.

## Optional dashboard section

1. Copy [plant-monitor-section.js](frontend/plant-monitor-section.js) into the Home Assistant configuration directory at `www/plant-monitor-section.js`. If you just created `www`, restart Home Assistant so it serves the directory.
2. Under **Settings → Dashboards → Resources**, add `/local/plant-monitor-section.js` as a **JavaScript module**. Reload the dashboard.
3. Edit an existing **Sections** view, add a section, and select **Plant Monitor**. Set the section to span two columns if you have room for side-by-side plants. The view collapses to a single column on a narrow screen.

For a YAML-managed Sections view, add this entry under its `sections:` list once the resource is loaded.

```yaml
- type: grid
  column_span: 2
  strategy:
    type: custom:plant-monitor
```

The section follows plant changes automatically. Plants are grouped by their Home Assistant area, using the moisture sensor’s area when the plant device has none. The green leaf marks a plant with a valid reading that does not need water. The red watering can follows the retained watering decision.

If you tried a preview, replace the preview resource URL with `/local/plant-monitor-section.js?v=0.2.1` after copying the released file to `www/plant-monitor-section.js`. Reload the dashboard before removing unused preview files.

The seven-day line shows hourly average moisture from Recorder statistics for the integration’s projected soil-moisture entity. Unrecorded periods may be missing, and brief peaks can be smoothed in the average. The current sensor status and the retained watering decision are displayed separately. If you exclude the projected moisture entities from Recorder, their charts will have no new data.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the integration design.
