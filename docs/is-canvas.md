# IS Canvas: Nutrifoto (Sprint 3)

> A coluna "Atividade I" foi reconstruída de uma descrição resumida do projeto. Confira com o canvas original e ajuste ao modelo usado pela disciplina.

| Bloco | Atividade I | Sprint 3 |
|---|---|---|
| Proposição de valor | Calcular as calorias de uma refeição a partir da foto | Registrar uma refeição sem pesar nem digitar item por item, com estimativa transparente e corrigível pelo usuário |
| Usuários | (conferir) | Adultos curiosos sobre a composição das refeições; não é ferramenta clínica |
| Entradas | Imagem da refeição | Imagem, observação digitada ou ditada, correções de nome e peso, chave da API |
| Saídas | Nome, peso, calorias e macronutrientes | Itens separados com peso e macros, totais, confiança, premissas, orientação em texto, áudio e histórico |
| Serviços de IA | (conferir) | Visão computacional, LLM de texto, voz (transcrição e síntese) |
| Supervisão humana | (conferir) | Revisão obrigatória antes da orientação |
| Limites | (conferir) | Sem diagnóstico, dieta, meta calórica ou medicação; recusa imagens que não são de comida |

## Arquitetura

```
Microfone ─► fala→texto ─┐
                         ▼
Foto ─► canvas (reduz e remove EXIF) ─► visão ─► JSON ─► validação
                                                            ▼
                                        revisão humana (nomes e pesos)
                                                            ▼
                                      cálculo local ─► LLM ─► texto ─► fala
                                                            ▼
                                              histórico (sessionStorage)
```

## Como medir se funciona (a fazer)

Pesar 10 refeições em balança, fotografar e comparar o erro percentual de peso e calorias antes e depois da revisão do usuário.
