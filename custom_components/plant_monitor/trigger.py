"""Automation triggers for Plant Monitor."""

from typing import Any, override

import probatio

from homeassistant.core import CALLBACK_TYPE, Context, HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.trigger import (
    Trigger,
    TriggerActionRunner,
    TriggerNotTriggeredReporter,
)
from homeassistant.helpers.typing import ConfigType

from .const import SIGNAL_WATERING_NEEDED


class WateringNeededTrigger(Trigger):
    """Fire when any monitored plant newly needs watering."""

    @override
    @classmethod
    async def async_validate_config(
        cls, hass: HomeAssistant, config: ConfigType
    ) -> ConfigType:
        """Accept a trigger with no target or options."""
        return probatio.Schema({})(config)

    @override
    async def async_attach_runner(
        self,
        run_action: TriggerActionRunner,
        did_not_trigger: TriggerNotTriggeredReporter | None = None,
    ) -> CALLBACK_TYPE:
        """Forward watering transitions to one automation."""

        @callback
        def watering_needed(payload: dict[str, Any], context: Context | None) -> None:
            run_action(payload, f"{payload['plant_name']} needs watering", context)

        return async_dispatcher_connect(
            self._hass, SIGNAL_WATERING_NEEDED, watering_needed
        )


async def async_get_triggers(hass: HomeAssistant) -> dict[str, type[Trigger]]:
    """Return the Plant Monitor automation triggers."""
    return {"watering_needed": WateringNeededTrigger}
