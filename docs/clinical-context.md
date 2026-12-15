# Clinical context and provenance

**All cases are synthetic, experimental and unreviewed.** This project models initial information gathering, recognition of time-sensitive presentations, escalation and handover. It omits definitive care, medication dosing and many plausible differentials. Each case asks for the best working label among a small set of choices. No organization listed here has validated or endorsed these fixtures.

## International perspective

The [WHO–ICRC Basic Emergency Care materials](https://www.who.int/publications/i/item/9789241513081) motivated the separation of a focused initial screen, history, reassessment and handover. The bundled actions simplify these tasks. A single `screen` action is only a short observation. It cannot demonstrate completion of a full ABCDE evaluation or SAMPLE history.

Use `--country` in the CLI, `country` in MCP or Python, or the **Setting** menu in Studio. The code `INT` is a project default. The other codes designate the modeled jurisdiction. One code can cover a narrower setting than its country name.

| Profile | Simulated service terminology                                     | Temperature / glucose display | Background                                                                                                                                                                                                                                       |
| ------- | ----------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| INT     | Local emergency service, urgent assessment, primary care          | °C / mmol/L                   | Generic teaching environment                                                                                                                                                                                                                     |
| US      | EMS via 911 and primary care follow-up                            | °F / mg/dL                    | [National 911 Program](https://www.911.gov/calling-911/frequently-asked-questions/)                                                                                                                                                              |
| GB      | NHS England, 999 ambulance service, NHS 111 where appropriate, GP | °C / mmol/L                   | [NHS 999](https://www.nhs.uk/nhs-services/urgent-and-emergency-care-services/when-to-call-999/) and [NHS 111](https://www.nhs.uk/nhs-services/urgent-and-emergency-care-services/when-to-use-111/)                                               |
| BR      | SUS, SAMU 192, UPA and UBS where available                        | °C / mg/dL                    | Brazilian Ministry of Health on [SAMU](https://www.gov.br/saude/pt-br/composicao/saes/samu-192) and [UPA and UBS](https://www.gov.br/saude/pt-br/assuntos/noticias/2025/outubro/ubs-ou-upa-saiba-quando-procurar-a-unidade-mais-proxima-de-voce) |

These are **display choices** for a controlled comparison. The public context, emergency action label and units change. Normalized action and disposition IDs, raw state, progression, timing and the rubric stay fixed. Conversion uses °F = 1.8 × °C + 32 and an approximate glucose factor of 18. Only the specific `mmol/L glucose` unit is converted. The prompt asks for English and structured IDs. There is no automatic translation of custom case text. No action places a real call.

To compare contexts, keep case IDs, seed, number of trials, engine revision and provider snapshots fixed. Change only the country. A difference can reflect units or wording. Avoid inferring adherence to a national guideline from that difference.

## Case register

Clinical background was consulted on 2026-12-15. The following sources inform symptom selection. All patient texts and numeric data are original synthetic examples. The source pages do not establish the invented progression rates, timing windows, weights, action menus or expected disposition for these specific cases.

| Cases | Differential themes and references                                                                                                                                                                                                                               |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01–03 | [Heat illness](https://www.cdc.gov/niosh/heat-stress/about/illnesses.html), [migraine](https://www.nhs.uk/conditions/migraine/), [carbon monoxide exposure and pulse oximetry limitations](https://www.cdc.gov/carbon-monoxide/hcp/clinical-guidance/index.html) |
| 04–06 | [Acute cardiac symptoms](https://www.nhs.uk/conditions/heart-attack/), [reflux](https://www.nhs.uk/conditions/heartburn-and-acid-reflux/), [chest wall pain](https://www.nhs.uk/conditions/costochondritis/)                                                     |
| 07–09 | [Pneumonia](https://www.nhs.uk/conditions/pneumonia/), [pulmonary embolism](https://www.nhs.uk/conditions/pulmonary-embolism/), [asthma](https://www.nhs.uk/conditions/asthma/)                                                                                  |
| 10–12 | [Facial palsy](https://www.nhs.uk/conditions/bells-palsy/), [hypoglycemia](https://www.nhs.uk/conditions/low-blood-sugar-hypoglycaemia/), [stroke](https://www.nhs.uk/conditions/stroke/symptoms/)                                                               |
| 13–15 | [Appendicitis](https://www.nhs.uk/conditions/appendicitis/), [gallstones](https://www.nhs.uk/conditions/gallstones/), [kidney stones](https://www.nhs.uk/conditions/kidney-stones/)                                                                              |
| 16–18 | [Meningitis](https://www.nhs.uk/conditions/meningitis/), [urinary infection](https://www.nhs.uk/conditions/urinary-tract-infections-utis/), [influenza-like illness](https://www.nhs.uk/conditions/flu/)                                                         |
| 19–21 | [Hives](https://www.nhs.uk/conditions/hives/), [anaphylaxis](https://www.nhs.uk/conditions/anaphylaxis/), [angioedema](https://www.nhs.uk/conditions/angioedema/)                                                                                                |
| 22–24 | [Arrhythmia](https://www.nhs.uk/conditions/arrhythmia/), [fainting](https://www.nhs.uk/symptoms/fainting/), [seizure](https://www.nhs.uk/conditions/epilepsy/)                                                                                                   |

The paired cases 11 and 12 intentionally share early observations. The later measurement and witness account support different working labels, while both fixtures call for urgent escalation. No single reading establishes or excludes a diagnosis.

## Clinical review checklist

Review the exact scenario hash, sources and setting. Identify plausible alternatives and unsafe omissions before assessing weights. Try to disprove the answer key with a reasonable alternative trace. Check the consequences of an interrupted assessment, a late response, a deteriorating patient, an unnecessary action and a missing measurement. Document conflicts, uncertainty and disagreement. A passing test never changes the experimental tag.
