-- Refresh stale seeded automation templates.
--
-- Gyms that opened Settings → Automation before the template copy was fixed
-- have rows containing the OLD defaults with {{offer}} / {{intro_link}}
-- placeholders that render as literal "[offer]"/"[intro_link]" in real sends.
-- Where a row still carries the old default VERBATIM (i.e. the gym never
-- customized it), replace it with the corrected default. Customized rows
-- are untouched.

update public.automation_rules
set email_body = $ne$Hi {{first_name}},

It's been {{days_since}} days since we last saw you at {{gym_name}} and we wanted to check in — everything okay?

The mats are waiting whenever you're ready — reply and we'll get you on the schedule.

— The {{gym_name}} team$ne$,
    sms_body = $ns$Hi {{first_name}}, it's {{gym_name}}. Been {{days_since}} days since your last class — we'd love to see you back on the mats!$ns$,
    updated_at = now()
where rule_key = 're_engagement'
  and email_body = $oe$Hi {{first_name}},

It's been {{days_since}} days since we last saw you at {{gym_name}} and we wanted to check in.

{{offer}}

The mats are waiting whenever you're ready — reply and we'll get you on the schedule.

— The {{gym_name}} team$oe$;

update public.automation_rules
set email_body = $ne$Hi {{first_name}},

Thanks for reaching out to {{gym_name}}! We'd love to have you on the mats.

Your first intro class is on us — just reply to this email and we'll get you scheduled. Bring comfortable clothes, no experience needed.

See you soon,
The {{gym_name}} team$ne$,
    sms_body = $ns$Hi {{first_name}}, this is {{gym_name}}! Thanks for reaching out — your first intro class is on us. Reply here and we'll get you scheduled.$ns$,
    updated_at = now()
where rule_key = 'new_lead_welcome'
  and email_body = $oe$Hi {{first_name}},

Thanks for reaching out to {{gym_name}}! We'd love to have you on the mats.

Your free 30-minute intro class is ready — claim it here:
{{intro_link}}

Bring comfortable clothes, no experience needed. Our coaches will walk you through fundamentals and answer any questions.

See you soon,
The {{gym_name}} team$oe$;
