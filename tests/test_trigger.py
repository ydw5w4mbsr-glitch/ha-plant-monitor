"""Exercise the watering trigger through a Home Assistant automation."""

from pathlib import Path

from homeassistant import bootstrap, loader
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.helpers import device_registry, entity_registry
from homeassistant.helpers.trigger import async_get_all_descriptions

DOMAIN = "plant_monitor"
ALOE = "sensor.aloe_moisture"
FERN = "sensor.fern_moisture"


async def test_watering_automation_and_config_entry_reload(tmp_path):
    """A single automation follows individual plants across lifecycle changes."""
    components = tmp_path / "custom_components"
    components.mkdir()
    integration = Path(__file__).resolve().parents[1] / "custom_components" / DOMAIN
    (components / DOMAIN).symlink_to(integration, target_is_directory=True)

    hass = HomeAssistant(str(tmp_path))
    hass.config.skip_pip = True
    loader.async_setup(hass)
    calls = []

    @callback
    def record_watering(call: ServiceCall) -> None:
        calls.append(call.data)

    hass.services.async_register("test", "record_watering", record_watering)
    config = {
        "automation": [
            {
                "id": "watering_test",
                "alias": "Watering test",
                "triggers": [{"trigger": "plant_monitor.watering_needed"}],
                "actions": [
                    {
                        "action": "test.record_watering",
                        "data": {
                            "plant_id": "{{ trigger.plant_id }}",
                            "plant_name": "{{ trigger.plant_name }}",
                            "moisture": "{{ trigger.moisture }}",
                            "dry_below": "{{ trigger.dry_below }}",
                            "clear_at": "{{ trigger.clear_at }}",
                            "dry_plant_count": "{{ trigger.dry_plant_count }}",
                            "dry_plants": "{{ trigger.dry_plants | list }}",
                        },
                    }
                ],
                "mode": "queued",
            }
        ]
    }

    async def sample(entity_id, state):
        hass.states.async_set(entity_id, state, {})
        await hass.async_block_till_done()

    def plant_entities(subentry_id):
        registry = entity_registry.async_get(hass)
        return {
            entity.translation_key: (entity.entity_id, entity.unique_id, entity.device_id)
            for entity in registry.entities.values()
            if entity.config_subentry_id == subentry_id
        }

    try:
        assert await bootstrap.async_from_config_dict(config, hass) is hass
        descriptions = await async_get_all_descriptions(hass)
        assert "plant_monitor.watering_needed" in descriptions
        flow = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
        result = await hass.config_entries.flow.async_configure(flow["flow_id"], {})
        entry = result["result"]
        for name, source in (("Aloe", ALOE), ("Fern", FERN)):
            flow = await hass.config_entries.subentries.async_init(
                (entry.entry_id, "plant"), context={"source": "user"}
            )
            await hass.config_entries.subentries.async_configure(
                flow["flow_id"],
                {"name": name, "moisture_sensor": source, "dry_below": 25, "clear_at": 35},
            )
            await hass.async_block_till_done()
        assert entry.state is ConfigEntryState.LOADED
        aloe, fern = entry.get_subentries_of_type("plant")

        await sample(ALOE, "40")
        await sample(ALOE, "20")
        await hass.async_start()
        await sample(FERN, "20")
        assert calls == []
        assert entry.runtime_data.dry_plant_count == 2

        await sample(ALOE, "35")
        await sample(FERN, "35")
        await sample(ALOE, "25")
        assert calls == []
        await sample(ALOE, "24")
        await sample(ALOE, "20")
        await sample(FERN, "17")
        assert [call["plant_id"] for call in calls] == [aloe.subentry_id, fern.subentry_id]
        assert calls[1] == {
            "plant_id": fern.subentry_id,
            "plant_name": "Fern",
            "moisture": 17.0,
            "dry_below": 25.0,
            "clear_at": 35.0,
            "dry_plant_count": 2,
            "dry_plants": ["Aloe", "Fern"],
        }

        identities = plant_entities(aloe.subentry_id)
        assert len(identities) == 5
        await sample(ALOE, "unavailable")
        await sample(FERN, "35")
        await sample(FERN, "invalid")
        await sample(FERN, "20")
        assert len(calls) == 2

        assert await hass.config_entries.async_reload(entry.entry_id)
        assert entry.runtime_data.get_plant_state(aloe.subentry_id).watering_needed
        assert len(calls) == 2
        replacement = "sensor.aloe_replacement"
        await sample(replacement, "31")
        hass.config_entries.async_update_subentry(
            entry,
            aloe,
            title="Aloe Vera",
            data={"moisture_sensor": replacement, "dry_below": 26, "clear_at": 36},
            unique_id=replacement,
        )
        await hass.async_block_till_done()
        assert plant_entities(aloe.subentry_id) == identities
        device_id = identities["status"][2]
        assert device_registry.async_get(hass).async_get(device_id).name == "Aloe Vera"
        await sample(ALOE, "40")
        assert entry.runtime_data.get_plant_state(aloe.subentry_id).moisture == 31
        assert len(calls) == 2

        await sample(replacement, "36")
        await sample(replacement, "21")
        assert len(calls) == 3
        assert calls[-1]["plant_name"] == "Aloe Vera"

        await sample(replacement, "36")
        hass.config_entries.async_update_subentry(
            entry,
            aloe,
            data={"moisture_sensor": replacement, "dry_below": 37, "clear_at": 40},
        )
        await hass.async_block_till_done()
        assert entry.runtime_data.get_plant_state(aloe.subentry_id).watering_needed
        assert len(calls) == 3

        await hass.services.async_call(
            "automation", "turn_off", {"entity_id": "automation.watering_test"},
            blocking=True,
        )
        await sample(replacement, "40")
        await sample(replacement, "21")
        assert len(calls) == 3
    finally:
        await hass.async_stop(force=True)
