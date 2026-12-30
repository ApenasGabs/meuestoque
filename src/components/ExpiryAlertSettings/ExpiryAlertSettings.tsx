import type { ReactElement } from "react";
import { useEffect, useState } from "react";
import { Alert } from "../Alert/Alert";
import { Badge } from "../Badge/Badge";
import { Button } from "../Button/Button";
import { Card, CardBody } from "../Card/Card";
import { Fieldset } from "../Fieldset/Fieldset";
import { useExpiryAlertStore } from "../../stores/expiryAlertStore";
import {
  EXPIRY_ALERT_DAY_PRESETS,
  EXPIRY_ALERT_HOUR_PRESETS,
} from "../../utils/stockStatus";

interface ExpiryAlertSettingsProps {
  userId: string | null;
  className?: string;
}

/**
 * Configuration card in /profile allowing the user to customize the expiration alert
 * lead time in days and an optional short urgent window in hours.
 *
 * @param props.userId - Authenticated user ID used to persist preferences in Supabase
 * @param props.className - Optional additional classes for the card container
 */
export const ExpiryAlertSettings = ({
  userId,
  className = "",
}: ExpiryAlertSettingsProps): ReactElement => {
  const expiryAlertDays = useExpiryAlertStore((state) => state.expiryAlertDays);
  const expiryAlertHours = useExpiryAlertStore((state) => state.expiryAlertHours);
  const saving = useExpiryAlertStore((state) => state.saving);
  const error = useExpiryAlertStore((state) => state.error);
  const fetchPreferences = useExpiryAlertStore((state) => state.fetchPreferences);
  const updatePreferences = useExpiryAlertStore((state) => state.updatePreferences);
  const [savedFeedback, setSavedFeedback] = useState<boolean>(false);

  useEffect(() => {
    if (!userId) return;
    void fetchPreferences(userId);
  }, [fetchPreferences, userId]);

  const handleSelectDays = async (days: number): Promise<void> => {
    setSavedFeedback(false);
    await updatePreferences(userId, { days, hours: expiryAlertHours });
    if (!useExpiryAlertStore.getState().error) {
      setSavedFeedback(true);
    }
  };

  const handleSelectHours = async (hours: number): Promise<void> => {
    setSavedFeedback(false);
    const nextHours = expiryAlertHours === hours ? null : hours;
    await updatePreferences(userId, { days: expiryAlertDays, hours: nextHours });
    if (!useExpiryAlertStore.getState().error) {
      setSavedFeedback(true);
    }
  };

  const handleClearHours = async (): Promise<void> => {
    setSavedFeedback(false);
    await updatePreferences(userId, { days: expiryAlertDays, hours: null });
    if (!useExpiryAlertStore.getState().error) {
      setSavedFeedback(true);
    }
  };

  return (
    <Card
      className={`card form border-primary/40 bg-primary/5 ${className}`.trim()}
      testId="expiry-alert-settings-card"
    >
      <CardBody className="py-2 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="section-title text-xs font-semibold uppercase tracking-wider">
            Alertas de validade
          </p>
          <Badge
            variant="primary"
            size="sm"
            className="text-xs font-semibold shrink-0"
            data-testid="expiry-alert-new-badge"
          >
            NOVO
          </Badge>
        </div>

        {error && (
          <Alert type="error" data-testid="expiry-alert-error">
            {error}
          </Alert>
        )}

        <Fieldset legend="Aviso antecipado (dias)">
          <p className="text-xs text-base-content/70 mb-2">
            Quantos dias antes do item aparecer em destaque
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Aviso antecipado em dias">
            {EXPIRY_ALERT_DAY_PRESETS.map((day) => {
              const isSelected = expiryAlertDays === day;
              return (
                <Button
                  key={day}
                  type="button"
                  variant={isSelected ? "primary" : "ghost"}
                  size="sm"
                  disabled={saving}
                  aria-pressed={isSelected}
                  className={`min-h-11 sm:min-h-9 ${isSelected ? "" : "border border-base-300"}`}
                  onClick={() => void handleSelectDays(day)}
                  data-testid={`expiry-alert-days-${day}`}
                >
                  {day}d
                </Button>
              );
            })}
          </div>
        </Fieldset>

        <Fieldset legend="Alerta urgente (horas)">
          <p className="text-xs text-base-content/70 mb-2">
            Alerta crítico nas últimas horas de validade
          </p>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Alerta urgente em horas"
          >
            {EXPIRY_ALERT_HOUR_PRESETS.map((hour) => {
              const isSelected = expiryAlertHours === hour;
              return (
                <Button
                  key={hour}
                  type="button"
                  variant={isSelected ? "primary" : "ghost"}
                  size="sm"
                  disabled={saving}
                  aria-pressed={isSelected}
                  className={`min-h-11 sm:min-h-9 ${isSelected ? "" : "border border-base-300"}`}
                  onClick={() => void handleSelectHours(hour)}
                  data-testid={`expiry-alert-hours-${hour}`}
                >
                  {hour}h
                </Button>
              );
            })}
          </div>
        </Fieldset>

        <div className="flex items-center justify-between gap-2 flex-wrap pt-1 text-xs text-base-content/75">
          <span data-testid="expiry-alert-summary">
            Ativo: {expiryAlertDays} {expiryAlertDays === 1 ? "dia" : "dias"}
            {expiryAlertHours !== null
              ? ` · ${expiryAlertHours}h urgente`
              : " · sem janela curta"}
            {saving ? " (salvando...)" : savedFeedback ? " · salvo" : ""}
          </span>
          {expiryAlertHours !== null && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={saving}
              className="min-h-11 sm:min-h-8 px-2 text-xs border border-base-300"
              onClick={() => void handleClearHours()}
              data-testid="expiry-alert-hours-clear"
            >
              Desativar horas
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
};
