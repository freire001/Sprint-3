# Mapa de riscos éticos

| Serviço | Risco | Controle implementado | O que ainda resta |
|---|---|---|---|
| Visão | Foto com rosto, documento ou localização | Aviso e consentimento; EXIF removido; instrução para não descrever pessoas | A foto não é inspecionada antes do envio |
| Visão | Alimento ou peso errado, ingrediente oculto | Confiança e premissas visíveis; edição de itens; revisão obrigatória | O usuário pode marcar a revisão sem conferir |
| Visão | Viés: pior desempenho em pratos regionais ou pouco comuns | Edição manual e observação em texto | Não foi medido |
| Visão | Imagem fora do escopo ou com instruções escritas | Recusa (`eh_comida = false`) e instrução de sistema | O modelo pode falhar na recusa |
| Texto | Alucinação ou conselho nocivo (restrição alimentar) | Instrução proíbe dieta, meta e jejum; selo "não é prescrição" | Instrução não é garantia |
| Texto | Gatilho para transtornos alimentares | Aviso; linguagem sem julgamento; sem metas de calorias | Números por si só podem ser gatilho |
| Fala → texto | Voz é dado pessoal; terceiros podem ser gravados | Consentimento; gravação só por clique, até 20 s; áudio não é salvo | O áudio vai ao Google |
| Fala → texto | Erro de transcrição, pior com sotaques e ruído | Texto aparece para conferência antes da análise | Depende do usuário |
| Texto → fala | Voz sintética soar como orientação profissional | Áudio começa declarando ser estimativa de IA | O tom da voz pode transmitir certeza |
| Todos | Dados sensíveis de saúde | Bloqueio por padrões (CPF, e-mail, telefone, termos de saúde) | Heurística incompleta |
| Todos | Uso dos dados pelo provedor na camada gratuita | Informado na tela antes do envio | Para uso real, usar plano pago e avaliar a LGPD |
| Todos | Vazamento da chave | Só em memória, enviada no cabeçalho, CSP restritiva | Visível a quem usa o próprio navegador |
