-- 024: tira dos planos as funções que ainda não existem (apareciam como "em breve" em planos pagos).
-- Quando forem lançadas, entram de novo por migração própria.
update plans set features = features - 'fidelidade' - 'relatorios_avancados' - 'multiusuario_avancado';
