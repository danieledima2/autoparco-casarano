// Collegamento al database Supabase (valori pubblici)
window.CONFIG = {
  url: 'https://fihponpppvqcvnqiihet.supabase.co',
  key: 'sb_publishable_0W4gFYqeiQEMUyUlyeaZYA_k9u6MZDL',
  email: {
    master:    'master@autoparco.local',
    consiglio: 'consiglio@autoparco.local',
    volontari: 'volontari@autoparco.local'
  },
  vapid: 'BOXMPSraqBnTTkVxrcqsgC_mT0f_cBAQjC2u-BkPEBIO6UBgeJx9yOMLgsqbm3-rRtXeJx-y3JfN2FsUCUKyVDc', // chiave pubblica per le notifiche
  minutiInattivita: 2 // lo schermo in sede torna ai Volontari dopo questi minuti
};
