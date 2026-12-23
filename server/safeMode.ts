export const WARMUP_PRESETS: Record<string, { label: string; daily_limit: number }> = {
  iniciante_10: { label: 'Iniciante / Chip Novo (10/dia)', daily_limit: 10 },
  crescimento_20: { label: 'Em Aquecimento (20/dia)', daily_limit: 20 },
  aquecido_40: { label: 'Conta Aquecida (40/dia)', daily_limit: 40 },
};

export interface SafeModeConfig {
  warmup_level: string;
  custom_daily_limit?: number | null;
  business_hours_start: number;
  business_hours_end: number;
  allow_saturday: boolean;
  saturday_end_hour: number;
  allow_sunday: boolean;
  min_delay_seconds: number;
  max_delay_seconds: number;
  batch_cooldown_every: number;
  batch_cooldown_minutes: number;
}

export interface SafeModeStatus {
  can_send: boolean;
  sent_today: number;
  daily_limit: number;
  remaining_today: number;
  in_business_hours: boolean;
  cooldown_remaining_sec: number;
  recommended_next_delay_sec: number;
  warnings: string[];
}

export function getDailyLimit(cfg: SafeModeConfig): number {
  if (cfg.custom_daily_limit && cfg.custom_daily_limit > 0) {
    return cfg.custom_daily_limit;
  }
  const preset = WARMUP_PRESETS[cfg.warmup_level] || WARMUP_PRESETS.iniciante_10;
  return preset.daily_limit;
}

export function isWithinBusinessHours(cfg: SafeModeConfig, now = new Date()): [boolean, string | null] {
  const jsDay = now.getDay(); // 0=Sun, 6=Sat
  const hour = now.getHours();

  if (jsDay === 0 && !cfg.allow_sunday) {
    return [false, 'Envios bloqueados aos domingos pelo Modo Seguro.'];
  }

  if (jsDay === 6) {
    if (!cfg.allow_saturday) {
      return [false, 'Envios bloqueados aos sábados pelo Modo Seguro.'];
    }
    if (!(cfg.business_hours_start <= hour && hour < cfg.saturday_end_hour)) {
      const startStr = String(cfg.business_hours_start).padStart(2, '0');
      const endStr = String(cfg.saturday_end_hour).padStart(2, '0');
      return [false, `Fora do horário comercial de sábado (${startStr}h às ${endStr}h).`];
    }
    return [true, null];
  }

  if (!(cfg.business_hours_start <= hour && hour < cfg.business_hours_end)) {
    const startStr = String(cfg.business_hours_start).padStart(2, '0');
    const endStr = String(cfg.business_hours_end).padStart(2, '0');
    return [false, `Fora do horário comercial (${startStr}h às ${endStr}h).`];
  }

  return [true, null];
}

export function evaluateSafeMode(
  sentToday: number,
  lastSentAtIso: string | null,
  partialCfg?: Partial<SafeModeConfig>,
  now = new Date(),
): SafeModeStatus {
  const cfg: SafeModeConfig = {
    warmup_level: 'iniciante_10',
    business_hours_start: 8,
    business_hours_end: 18,
    allow_saturday: true,
    saturday_end_hour: 13,
    allow_sunday: false,
    min_delay_seconds: 45,
    max_delay_seconds: 120,
    batch_cooldown_every: 10,
    batch_cooldown_minutes: 10,
    ...partialCfg,
  };

  const dailyLimit = getDailyLimit(cfg);
  const remaining = Math.max(0, dailyLimit - sentToday);
  const warnings: string[] = [];

  if (remaining <= 0) {
    warnings.push(`Limite diário de aquecimento atingido (${sentToday}/${dailyLimit}). Retome amanhã.`);
  }

  const [inHours, hoursMsg] = isWithinBusinessHours(cfg, now);
  if (!inHours && hoursMsg) {
    warnings.push(hoursMsg);
  }

  const minD = Math.min(cfg.min_delay_seconds, cfg.max_delay_seconds);
  const maxD = Math.max(cfg.min_delay_seconds, cfg.max_delay_seconds);
  const recommendedDelay = Math.floor(Math.random() * (maxD - minD + 1)) + minD;

  let cooldownRemaining = 0;
  if (lastSentAtIso && sentToday > 0) {
    const lastSentMs = Date.parse(lastSentAtIso);
    if (Number.isFinite(lastSentMs)) {
      const elapsed = Math.max(0, Math.floor((now.getTime() - lastSentMs) / 1000));
      let requiredWait = cfg.min_delay_seconds;
      if (cfg.batch_cooldown_every > 0 && sentToday % cfg.batch_cooldown_every === 0) {
        requiredWait = Math.max(requiredWait, cfg.batch_cooldown_minutes * 60);
        if (elapsed < requiredWait) {
          cooldownRemaining = requiredWait - elapsed;
          warnings.push(
            `Pausa automática de bloco (${cfg.batch_cooldown_every} envios): aguarde ${cooldownRemaining}s.`,
          );
        }
      } else if (elapsed < requiredWait) {
        cooldownRemaining = requiredWait - elapsed;
        warnings.push(`Cooldown entre envios ativo: aguarde ${cooldownRemaining}s.`);
      }
    }
  }

  const canSend = remaining > 0 && inHours && cooldownRemaining === 0;

  return {
    can_send: canSend,
    sent_today: sentToday,
    daily_limit: dailyLimit,
    remaining_today: remaining,
    in_business_hours: inHours,
    cooldown_remaining_sec: cooldownRemaining,
    recommended_next_delay_sec: recommendedDelay,
    warnings,
  };
}
