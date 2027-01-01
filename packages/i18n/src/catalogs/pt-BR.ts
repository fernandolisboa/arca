import { departure } from './pt-BR-departure.js';
import { reports } from './pt-BR-report.js';
import { recognition } from './pt-BR-recognition.js';
import { regions } from './pt-BR-regions.js';
import { documentGuide } from './pt-BR-document-guides.js';
import { occupationGroups, occupations } from './pt-BR-occupations.js';
import { studyFieldGroups, studyFields } from './pt-BR-study-fields.js';

/**
 * The pt-BR catalog, in ICU message format. Domain terms use the labels in CONTEXT.md.
 */
export const ptBR = {
  app: {
    name: 'Arca',
    description: 'Assessoria de imigração para a sua família, do planejamento até a chegada.',
  },
  shell: {
    skipToContent: 'Pular para o conteúdo',
    navigation: 'Navegação principal',
    openMenu: 'Abrir menu',
    closeMenu: 'Fechar menu',
    navigationGroup: 'Navegar',
    accountGroup: 'Sua conta',
    collapseMenu: 'Recolher menu',
    expandMenu: 'Expandir menu',
    home: 'Página inicial',
    /** The five navigation areas, in the order of the journey (ADR-0047). */
    areas: {
      home: 'Início',
      family: 'Família',
      destinations: 'Destinos',
      plan: 'Plano',
      vault: 'Cofre',
    },
    /** The pages of the areas with more than one, beneath the area or as its tabs. */
    pages: {
      people: 'Pessoas',
      brief: 'Relato',
      questionnaire: 'Questionário',
      compare: 'Comparar destinos',
      routes: 'Rotas',
      familyPlan: 'Plano da família',
      reports: 'Relatórios',
      documents: 'Documentos',
      recognition: 'Revalidação',
      departure: 'Saída do país',
    },
    /** The accessible name of the current area's row of tabs. */
    areaPages: 'Páginas de {area}',
    /** Entries outside the areas. */
    nav: {
      knowledge: 'Regras',
      settings: 'Configurações',
      /** The same entry in a phone dock, whose cells hold about eight letters. */
      settingsShort: 'Ajustes',
    },
  },
  /** The Settings page (spec 0006, R9). Option labels follow the axis identifiers. */
  settings: {
    title: 'Configurações',
    lead: 'Aparência, navegação, acessibilidade e a sua conta.',
    /** The names the list of the account's other screens is known by. */
    accountPages: 'Mais da sua conta',
    /** The page's categories, in its side menu on wide screens and on top on phones. */
    sections: {
      label: 'Categorias',
      appearance: 'Aparência',
      navigation: 'Navegação',
      accessibility: 'Acessibilidade',
      account: 'Conta',
      knowledge: 'Base de conhecimento',
      ai: 'IA',
      help: 'Ajuda',
      signIn:
        'Entre na sua conta para ver os avisos de segurança, baixar seus dados ou excluir a conta.',
    },
    /** The account's notification channels (spec 0005, R7). */
    notifications: {
      title: 'Avisos de segurança',
      intro:
        'O Arca avisa quando algo muda na segurança da sua conta, como uma entrada nova ou uma chave de acesso removida. Os avisos sempre chegam por email e também podem aparecer nos seus dispositivos.',
      email: 'Email da conta',
      emailNote: 'Sempre ligado. Os avisos de segurança não podem ser desligados.',
      device: '{browser} · {os}',
      thisDevice: 'Este dispositivo',
      lastSuccess: 'Último aviso entregue em {date}',
      noneYet: 'Nenhum aviso entregue ainda',
      enable: 'Receber avisos neste dispositivo',
      remove: 'Parar os avisos',
      enabling: 'Permita as notificações na janela do navegador.',
      waiting: 'Confirme no seu dispositivo para continuar.',
      done: '{done, select, enabled {Pronto. Os avisos vão aparecer neste dispositivo.} removed {Pronto. Esse dispositivo não recebe mais avisos.} other {}}',
      unavailable:
        '{reason, select, install {Para receber avisos aqui, adicione o Arca à tela de início e abra o app por lá.} unsupported {Este navegador não mostra avisos do Arca. Eles continuam chegando por email.} not_set_up {Os avisos nos dispositivos ainda não estão disponíveis. Por enquanto, eles chegam por email.} denied {As notificações do Arca estão bloqueadas neste navegador. Para receber avisos aqui, libere as notificações do site nas configurações do navegador.} other {}}',
      failure:
        '{reason, select, denied {As notificações não foram liberadas, então este dispositivo não vai receber avisos.} cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} too_many {Sua conta já recebe avisos em {max} dispositivos. Pare os avisos em um deles antes de ligar outro.} not_found {Isso não está mais na sua lista. Atualize a página.} limited {Muitas tentativas. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
      listFailure: 'Não conseguimos carregar a lista agora. Tente de novo em instantes.',
    },
    dataExport: {
      title: 'Seus dados',
      intro:
        'A exportação dos dados gera um arquivo com tudo o que o Arca guarda sobre a sua conta.',
      start: 'Baixar meus dados',
      confirmLead:
        'O arquivo traz seu email, suas chaves de acesso, seus dispositivos e o histórico de segurança da conta. Guarde em um lugar seguro e não mande para ninguém. Para baixar, confirme com sua chave de acesso.',
      confirm: 'Confirmar e baixar',
      cancel: 'Agora não',
      waiting: 'Confirme no seu dispositivo para continuar.',
      done: 'Pronto. O arquivo está nos seus downloads.',
      failure:
        '{reason, select, cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} limited {Muitas tentativas. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
      fileName: 'arca-meus-dados-{date}.json',
    },
    accountDeletion: {
      title: 'Excluir conta',
      intro:
        'A conta e os dados dela são apagados 7 dias depois do pedido. Nesse meio-tempo, dá para cancelar.',
      start: 'Excluir minha conta',
      confirmLead:
        'Todos os dispositivos serão desconectados agora. Passados 7 dias, a conta e os dados dela serão apagados de vez, sem volta. Se quiser guardar uma cópia, baixe seus dados antes. Para continuar, confirme com sua chave de acesso.',
      keptPeople:
        'Os dados de {names} também serão apagados do caso, porque quem cuida deles é você. Para que outra pessoa da família continue cuidando desses dados, passe os cuidados para ela antes de excluir a conta.',
      keptPeopleUnknown:
        'Não conseguimos ver agora de quem você cuida no caso. As pessoas de quem você cuida são apagadas junto com a conta, então confira na área da família antes de excluir.',
      handOver: 'Abrir a área da família',
      confirm: 'Confirmar exclusão',
      cancel: 'Agora não',
      waiting: 'Confirme no seu dispositivo para continuar.',
      done: 'Pedido recebido. A conta será apagada a partir de {dueAt}. Até lá, é só entrar de novo para cancelar.',
      failure:
        '{reason, select, cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} limited {Muitas tentativas. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} tooLate {O prazo para cancelar acabou, e a conta já está sendo apagada.} other {Não deu certo desta vez. Tente de novo.}}',
    },
    /** Configurações › IA (ADR-0031). */
    ai: {
      intro:
        'As chaves de API e os modelos que o Arca usa quando alguém pede para atualizar uma regra. Só quem administra vê esta parte.',
      loadFailure: 'Não deu para carregar as configurações de IA agora.',
      keysTitle: 'Chaves de API',
      ownerOnly: 'Só quem está na lista de donos salva ou remove uma chave.',
      providers: {
        anthropic: {
          name: 'Anthropic (Claude)',
          use: 'Pesquisa e correção das regras, leitura do texto livre da família e resumo das regras.',
          hint: 'Crie a chave no console da Anthropic. Ela começa com sk-ant-.',
        },
        typesafe: {
          name: 'TypeSafe (Jev)',
          use: 'Conferência de cada item da regra contra o trecho da fonte oficial.',
          hint: 'Crie a chave no console da TypeSafe.',
        },
      },
      keyState: {
        set: 'Salva',
        environment: 'Da Vercel',
        none: 'Sem chave',
        unreadable: 'Não abre',
      },
      lastFour: 'Termina em {lastFour} · salva em {since}',
      unreadable:
        'A chave salva não abre mais, provavelmente porque a chave de criptografia mudou. Salve a chave de novo.',
      keyLabel: 'Chave de API',
      replace: 'Trocar',
      cancel: 'Cancelar',
      save: 'Salvar',
      remove: 'Remover',
      test: 'Testar',
      tested: {
        ok: 'A chave funciona.',
        no_key: 'Não tem chave para testar.',
        unreadable: 'A chave salva não abre. Salve de novo.',
        rejected: 'O provedor recusou a chave. Confira se ela foi revogada.',
        unavailable: 'Não deu para falar com o provedor agora. Tente daqui a pouco.',
        failure: 'Não deu para testar agora.',
        tooMany: 'Muitos testes seguidos. Espere um pouco.',
      },
      notices: {
        saved: 'Chave salva. Se ela substituiu outra, revogue a antiga no console do provedor.',
        removed: 'Chave removida. Revogue-a também no console do provedor.',
        invalid: 'Isso não parece uma chave desse provedor. Nada foi salvo.',
        failure: 'Não deu certo. Nada mudou.',
        tooMany: 'Muitas mudanças hoje. Tente amanhã.',
        keysOff: 'Este ambiente ainda não guarda chaves: falta a chave de criptografia na Vercel.',
      },
      stagesTitle: 'Modelo de cada etapa',
      stages: {
        research: {
          name: 'Pesquisa',
          lead: 'Lê as fontes oficiais e escreve a nova versão da regra.',
        },
        validation: {
          name: 'Validação',
          lead: 'Diz, item por item, se o trecho citado sustenta o valor da regra.',
        },
        correction: {
          name: 'Correção',
          lead: 'Refaz só os itens que a conferência ou o código recusaram.',
        },
        report: {
          name: 'Relatório da família',
          lead: 'Escreve as estratégias do relatório a partir do caso da família e das regras do Arca.',
        },
      },
      reportCosts: {
        title: 'Custo dos relatórios',
        lead: 'As últimas 30 tentativas do Arca de escrever um relatório, de qualquer pessoa, e quanto cada uma gastou.',
        empty: 'Ninguém pediu um relatório ainda.',
        at: 'Quando',
        model: 'Modelo',
        outcome: 'Resultado',
        calls: 'Chamadas',
        tokens: 'Tokens (entrada / saída / cache)',
        cost: 'Custo',
        written: 'Escrito',
        notWritten: 'Sem relatório',
        costUnknown: 'Sem preço para este modelo',
        costScripted: 'Teste, sem IA. Não custou nada.',
      },
      default: 'Padrão',
      model: 'Modelo',
      costlier: 'Custa cerca de {factor}x o preço do {base} para o mesmo trabalho.',
      effort: 'Esforço',
      noEffort: 'Não se aplica',
      saveStages: 'Salvar mudanças',
      efforts: {
        low: 'Baixo',
        medium: 'Médio',
        high: 'Alto',
        xhigh: 'Muito alto',
        max: 'Máximo',
      },
      stageNotices: {
        saved: 'Salvo.',
        failure: 'Não deu para salvar tudo. Confira e tente de novo.',
        tooMany: 'Muitas mudanças hoje. Tente amanhã.',
      },
    },
    /** Replaying the guided tour (#123). */
    help: {
      intro:
        'O tour mostra onde fica cada coisa. As dicas aparecem na primeira vez que você abre uma tela.',
      replayTour: 'Ver o tour de novo',
      replayHints: 'Mostrar as dicas de novo',
      unavailable:
        'O tour aparece para quem entrou em uma conta confirmada e sem aviso de segurança pendente.',
      hintsBack: 'Pronto. Cada dica volta a aparecer quando você abrir a tela dela.',
    },
    appearance: {
      title: 'Aparência',
      intro:
        'As mudanças valem na hora e ficam salvas neste aparelho. Enquanto você não escolher, vale a opção marcada como Padrão.',
      defaultTag: 'Padrão',
      clearSection: 'Voltar estas opções ao padrão',
      cleared: 'Estas opções voltaram ao padrão.',
      looks: {
        legend: 'Visuais prontos',
        logbook: 'Diário de bordo',
        map: 'Mapa da travessia',
        dashboard: 'Painel sereno',
        description:
          'Um toque troca as cores, as fontes, os cantos, a navegação em telas grandes e o estilo do início. Depois, mude o que quiser.',
        custom:
          'Personalizado: você mudou alguma dessas opções. Escolha um visual para voltar a ele.',
      },
      theme: {
        legend: 'Cores',
        paper: 'Papel',
        notebook: 'Caderno',
        serene: 'Sereno',
        panel: 'Painel',
      },
      mode: {
        legend: 'Claro ou escuro',
        dark: 'Escuro',
        light: 'Claro',
        system: 'Igual ao aparelho',
      },
      font: {
        legend: 'Fontes',
        sample: 'Aa',
        retro: 'Retrô',
        expressive: 'Expressiva',
        editorial: 'Editorial',
        elegant: 'Elegante',
        geometric: 'Geométrica',
        friendly: 'Amigável',
        readable: 'Leitura fácil',
        dyslexic: 'OpenDyslexic',
        clean: 'Limpa',
        technical: 'Técnica',
      },
      corners: {
        legend: 'Cantos',
        square: 'Retos',
        soft: 'Suaves',
        round: 'Arredondados',
      },
      navNarrow: {
        legend: 'Navegação no celular',
        menu: 'Menu',
        'fixed-dock': 'Barra fixa embaixo',
        'floating-dock': 'Barra flutuante',
      },
      navWide: {
        legend: 'Navegação em telas grandes',
        menu: 'Menu',
        top: 'Barra no topo',
        side: 'Coluna lateral',
        'floating-dock': 'Barra flutuante',
      },
      dockEdge: {
        legend: 'Lado da barra flutuante',
        description: 'Também dá para arrastar a barra pela alça.',
        bottom: 'Embaixo',
        left: 'Esquerda',
        right: 'Direita',
      },
      navCollapse: {
        legend: 'Tamanho do menu',
        description:
          'Na barra do topo e na coluna lateral, o botão de setas troca o tamanho na hora.',
        expanded: 'Ícones e nomes',
        collapsed: 'Só ícones',
      },
      navAutoHide: {
        legend: 'Esconder o menu',
        description:
          'O menu sai da frente quando você rola a página para baixo e volta quando rola para cima. A coluna lateral fica escondida e aparece quando o mouse encosta na borda esquerda ou pelo botão na borda, na tela de toque.',
        off: 'Sempre à vista',
        on: 'Esconder sozinho',
      },
      textSize: {
        legend: 'Tamanho do texto',
        '75': '75%',
        '90': '90%',
        '100': '100%',
        '112': '112%',
        '125': '125%',
        '150': '150%',
      },
      contrast: {
        legend: 'Contraste',
        standard: 'Normal',
        high: 'Alto',
      },
      motion: {
        legend: 'Animações',
        on: 'Ligadas',
        off: 'Desligadas',
        reduced: 'Seu aparelho está com movimento reduzido, então as animações ficam desligadas.',
      },
      homeStyle: {
        legend: 'Estilo do início',
        description: 'Muda a página inicial. O caso é o mesmo nos três; só muda o desenho.',
        logbook: 'Diário de bordo',
        map: 'Mapa da travessia',
        dashboard: 'Painel sereno',
      },
    },
  },
  /** The guided tour (#123): `tour.<tour>.<step>` follows the ids in the app's tour list. */
  tour: {
    step: '{current} de {total}',
    skip: 'Pular',
    back: 'Voltar',
    next: 'Próximo',
    done: 'Concluir',
    gotIt: 'Entendi',
    app: {
      home: {
        title: 'Comece pelo Início',
        body: 'Aqui aparece o próximo passo da sua família e o que já ficou pronto.',
      },
      family: {
        title: 'Quem vai com você',
        body: 'Em Família você coloca quem vai junto e responde às perguntas que o Arca usa para avaliar as rotas.',
      },
      destinations: {
        title: 'Para onde ir',
        body: 'Em Destinos você compara os países pelo que mais pesa para vocês e vê as rotas que servem à família.',
      },
      vault: {
        title: 'Documentos trancados',
        body: 'O Cofre guarda os seus documentos com uma chave que só existe nos seus dispositivos.',
      },
      settings: {
        title: 'Do seu jeito',
        body: 'Aqui você muda as cores, a letra e o menu. Em Ajuda, dá para rever este tour.',
      },
    },
    family: {
      screen: {
        title: 'Comece por aqui',
        body: 'Coloque quem vai com você. Depois responda às perguntas, e o Arca mostra as rotas que servem para a família.',
      },
    },
    recognition: {
      screen: {
        title: 'Para exercer lá fora',
        body: 'Cada etapa traz a página oficial de onde saiu. Quem da família tem a profissão anotada aparece no topo.',
      },
    },
    reports: {
      screen: {
        title: 'Os relatórios da família',
        body: 'Cada relatório fica como foi escrito, com a data. Quando algo muda, ele avisa, e você pede outro.',
      },
    },
    departure: {
      screen: {
        title: 'O que resolver antes de ir',
        body: 'Cada item traz a página oficial de onde saiu. Abra a fonte antes de agir: prazos e regras mudam.',
      },
    },
    compare: {
      screen: {
        title: 'Monte a sua ordem',
        body: 'Ajuste os pesos do que importa para você. A ordem dos países muda junto.',
      },
    },
    vault: {
      screen: {
        title: 'Guarde os documentos aqui',
        body: 'Crie o cofre uma vez e abra com a sua chave de acesso. Depois é só adicionar os documentos.',
      },
    },
    knowledge: {
      screen: {
        title: 'Revise antes de ativar',
        body: 'As regras propostas vêm separadas por país. Abra cada uma, confira com as fontes e decida. Nada muda até você ativar.',
      },
    },
  },
  /** The browser tab's name; most screens use the name the menu gives them. */
  pageTitle: {
    format: '{page} · Arca',
    report: 'Relatório da família',
    sharedReport: 'Relatório compartilhado',
  },
  notFound: {
    title: 'Página não encontrada',
    body: 'O endereço pode ter mudado, ou o link veio incompleto.',
    home: 'Voltar ao início',
  },
  failure: {
    title: 'Algo deu errado',
    body: 'Esta tela não abriu como devia. O que você já salvou continua guardado.',
    retry: 'Tentar de novo',
  },
  health: {
    title: 'Status do serviço',
    checking: 'Verificando…',
    status:
      '{status, select, ok {Tudo funcionando} degraded {Funcionando com limitações} other {Status desconhecido}}',
    unreachable: 'Não conseguimos falar com o serviço agora. Tente de novo em instantes.',
    retry: 'Tentar de novo',
  },
  /** Passkey sign-in (spec 0003, R3). Arca has no passwords; accounts come only from invites. */
  signIn: {
    title: 'Entrar',
    lead: 'Use a chave de acesso salva no seu celular ou computador. Não tem senha para lembrar.',
    account: 'Conta',
    accountHint: 'Toque ou clique no campo para ver as chaves de acesso salvas neste dispositivo.',
    button: 'Entrar com chave de acesso',
    waiting: 'Confirme no seu dispositivo para continuar.',
    failure:
      '{reason, select, cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} refused {Essa chave de acesso não abriu nenhuma conta. Se você criou essa chave há menos de {hours} horas, espere ela passar a valer, ou tente com outra.} limited {Muitas tentativas de entrar por esta conexão. Espere um pouco e tente de novo.} unavailable {Este navegador não aceita chaves de acesso. Abra o Arca em um navegador atualizado, como Chrome, Safari, Edge ou Firefox.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} closed {O Arca ainda não abriu. Tente de novo mais tarde.} other {Não deu certo desta vez. Tente de novo.}}',
    inviteOnly: 'Ainda não tem conta? O Arca funciona só por convite. Peça um a quem já usa.',
    closed: 'Por enquanto, o Arca não aceita contas novas nem recuperação de conta.',
    lostAccess: 'Perdeu todas as suas chaves de acesso?',
    recover: 'Recuperar a conta',
  },
  session: {
    signedIn: 'Você entrou como {email}.',
    signIn: 'Entrar',
    signOut: 'Sair',
    signingOut: 'Saindo…',
    signOutFailure: 'Não deu para sair agora. Tente de novo.',
    /** Signing out or leaving the page while the vault's new secret is on screen, or being made (ADR-0018). */
    unsavedSecret: {
      title: 'Você ainda não guardou o segredo do cofre',
      body: 'Se você sair agora, este segredo some da tela e não aparece de novo. Sem ele, o cofre pode não abrir mais, nem neste dispositivo.',
      stay: 'Voltar e guardar',
      leave: 'Sair assim mesmo',
    },
    loading: 'Carregando…',
    /** The session could not be read, which says nothing about being signed in. */
    unreachable: {
      title: 'Não conseguimos falar com o Arca',
      body: 'Veja se a internet está funcionando e tente de novo. O que você já salvou continua guardado.',
      retry: 'Tentar de novo',
    },
    kitPending:
      'Falta guardar o seu kit de recuperação. Sem ele, perder todas as chaves de acesso deixa você fora da conta.',
    kitLink: 'Guardar o kit agora',
    unconfirmed:
      'Sua conta está aguardando a confirmação de quem convidou você. Até lá, você não consegue convidar ninguém nem enviar documentos.',
    devices: 'Dispositivos',
    pendingPasskey:
      'Uma chave de acesso nova foi criada na sua conta. Ela passa a valer em {activeFrom}. Se não foi você, cancele agora.',
    pendingLink: 'Ver a chave nova',
    deletionPending:
      'Sua conta será apagada a partir de {dueAt}. Enquanto isso, só dá para cancelar a exclusão.',
    deletionCancel: 'Cancelar a exclusão',
    recoveryPending:
      'Alguém pediu a recuperação da sua conta e criou uma chave de acesso nova. Quando ela passar a valer, este dispositivo é desconectado. Até lá, você só pode ver este aviso e cancelar a recuperação. Se não foi você, cancele agora.',
    recoveryLink: 'Cancelar a recuperação',
  },
  home: {
    greeting: '{part, select, morning {Bom dia.} afternoon {Boa tarde.} other {Boa noite.}}',
    greetingNamed:
      '{part, select, morning {Bom dia, {name}.} afternoon {Boa tarde, {name}.} other {Boa noite, {name}.}}',
    nextStep: 'Próximo passo',
    next: {
      family: {
        title: 'Conte a história da sua família',
        body: 'Quem vocês são, o que fazem e o que querem do novo país, do seu jeito. O Arca guarda o relato, e só você lê.',
        action: 'Escrever o relato',
        secondary: 'Prefere ir direto ao questionário?',
      },
      start: {
        title: 'Começar o caso',
        body: 'Coloque as pessoas da família. Cada uma decide depois quem vê os dados dela.',
        action: 'Começar',
      },
      questions: {
        title: 'Responder ao questionário',
        body: '{left, plural, =0 {Com as respostas, o Arca compara os destinos e mostra as rotas que servem para vocês.} one {Falta # pergunta. Com as respostas, o Arca compara os destinos e mostra as rotas que servem para vocês.} other {Faltam # perguntas. Com as respostas, o Arca compara os destinos e mostra as rotas que servem para vocês.}}',
        action: 'Continuar',
      },
      routes: {
        title: 'Ver as rotas que servem',
        body: 'As perguntas estão respondidas. Veja quais rotas servem para cada pessoa e o que falta em cada uma.',
        action: 'Ver as rotas',
      },
    },
    stages: {
      label: 'Etapas do caso',
      family: 'Contar a história da família',
      questions: 'Completar e confirmar os dados',
      routes: 'Ver as rotas que servem',
      progress: '{answered} de {total}',
    },
    /** The Diário de bordo home's stages as stamps, and each person's questionnaire. */
    crossing: {
      title: 'A travessia',
      position: 'Etapa {current} de {total}',
      people: 'Quem já respondeu',
      done: 'Feita',
      here: 'Vocês estão aqui',
      answers: '{answered} de {total} respostas',
      after: {
        questions: 'Depois do relato',
        routes: 'Depois das respostas',
      },
    },
    shortcuts: 'Atalhos',
    brief: {
      kicker: 'Comece por aqui',
      callTitle: 'Conte o que a família quer',
      callBody:
        'O questionário guarda os fatos. No relato cabem os planos: abrir um negócio, a cidade dos sonhos, o que vocês não aceitam. Só você lê.',
      write: 'Escrever o relato',
      updated: 'Relato atualizado em {when}.',
      edit: 'Editar o relato',
    },
    reports: {
      body: 'Do relato e das regras conferidas, o Arca monta um plano com caminhos, prós e contras.',
      write: 'Pedir um relatório',
    },
    destinations: {
      title: 'Destinos',
      body: 'Compare os países lado a lado e veja quais rotas servem para cada pessoa.',
      compare: 'Comparar destinos',
      routes: 'Ver as rotas da família',
    },
    plan: {
      title: 'Plano',
      body: 'Quem vai primeiro e por qual rota, com os documentos e a saída do país.',
      open: 'Abrir o plano da família',
    },
    vault: {
      title: 'Cofre',
      body: 'Os documentos da família, protegidos no seu dispositivo antes do envio.',
      open: 'Abrir o cofre',
    },
    family: {
      title: 'Família',
      people: '{count, plural, one {pessoa no caso} other {pessoas no caso}}',
      accounts:
        '{count, plural, =0 {Ninguém mais tem conta ainda.} one {Mais 1 pessoa já tem conta.} other {Mais # pessoas já têm conta.}} Convide quem vai junto para cada um cuidar dos próprios dados.',
      empty: 'O caso ainda não começou.',
      invite: 'Convidar alguém',
    },
    rules: {
      title: 'Regras',
      pending: '{count, plural, one {versão proposta} other {versões propostas}}',
      body: 'Nenhuma regra muda sem a sua aprovação.',
      open: 'Revisar',
    },
    signedOut: 'Entre com a sua chave de acesso para continuar.',
    /** The Painel sereno home's blocks, each reading its own page's data. */
    dashboard: {
      destinations: 'Destinos no topo',
      noRanking:
        'Nenhum país tem nota ainda. Em Comparar destinos, diga o que pesa mais para vocês.',
      plan: 'Plano da família',
      planEmpty: 'Nenhuma mudança no plano ainda.',
      moves:
        '{count, plural, one {# mudança} other {# mudanças}} em {stages, plural, one {# etapa} other {# etapas}}',
      unplanned:
        '{count, plural, =0 {Todo mundo já está numa etapa.} one {1 pessoa ainda sem etapa.} other {# pessoas ainda sem etapa.}}',
      reports: 'Relatórios',
      latest: 'Último relatório',
      writing: 'O Arca está escrevendo um relatório.',
      allReports: 'Ver os relatórios',
      loading: 'Carregando…',
      failed: 'Não deu para carregar esta parte.',
      retry: 'Tentar de novo',
    },
  },
  /** Creating the first account (spec 0003, R2): the owner's link request, then the passkey. */
  enroll: {
    request: {
      title: 'Criar a primeira conta',
      lead: 'Esta página é para quem instalou o Arca. Digite o código de cadastro que você gerou e o seu email. Vamos mandar um link para você criar a sua chave de acesso.',
      code: 'Código de cadastro',
      email: 'Email',
      submit: 'Enviar o link',
      sending: 'Enviando…',
      sent: 'Pronto. Abra o email que mandamos e siga o link. Ele vale por 30 minutos.',
      failure:
        '{reason, select, not_found {Esse código não serve. Ou ele está errado, ou o Arca já tem uma conta.} email_unavailable {O Arca ainda não consegue mandar emails. Tente de novo mais tarde.} limited {Muitas tentativas por esta conexão. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} closed {O Arca ainda não abriu. Tente de novo mais tarde.} other {Não deu certo desta vez. Tente de novo.}}',
    },
    register: {
      title: 'Criar sua chave de acesso',
      lead: 'Digite de novo o código de cadastro. Depois, o seu celular ou computador vai pedir para salvar uma chave de acesso para o Arca.',
      code: 'Código de cadastro',
      submit: 'Criar chave de acesso',
      waiting: 'Confirme no seu dispositivo para continuar.',
      failure:
        '{reason, select, expired {Este link não vale mais. Peça um novo.} invalid_code {Esse código não confere. Confira e tente de novo.} cancelled {Não deu para criar a chave de acesso. Tente de novo quando quiser.} refused {Não deu para criar a conta com esta chave de acesso. Se a conta já existe, entre com a sua chave.} unavailable {Este navegador não aceita chaves de acesso. Abra o link em um navegador atualizado, como Chrome, Safari, Edge ou Firefox.} limited {Muitas tentativas por esta conexão. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} closed {O Arca ainda não abriu. Tente de novo mais tarde.} other {Não deu certo desta vez. Tente de novo.}}',
      newLink: 'Pedir um novo link',
      signIn: 'Entrar',
    },
  },
  /** Accepting an invite (spec 0003, R2): who sent it, then the passkey. */
  acceptInvite: {
    title: 'Aceitar o convite',
    from: '{email} convidou você para usar o Arca.',
    lead: 'Para entrar, o seu celular ou computador vai salvar uma chave de acesso para o Arca. Não precisa de senha.',
    checking: 'Conferindo o convite…',
    submit: 'Criar chave de acesso',
    waiting: 'Confirme no seu dispositivo para continuar.',
    failure:
      '{reason, select, expired {Este convite não vale mais. Peça um novo a quem convidou você.} cancelled {Não deu para criar a chave de acesso. Tente de novo quando quiser.} refused {Não deu para criar a conta com esta chave de acesso. Se você já tem conta, entre com a sua chave.} unavailable {Este navegador não aceita chaves de acesso. Abra o link em um navegador atualizado, como Chrome, Safari, Edge ou Firefox.} limited {Muitas tentativas por esta conexão. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} closed {O Arca ainda não abriu. Tente de novo mais tarde.} other {Não deu certo desta vez. Tente de novo.}}',
    noLink: 'Abra o link do email de convite para criar sua conta.',
    checkFailure:
      '{reason, select, limited {Muitas tentativas por esta conexão. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} closed {O Arca ainda não abriu. Tente de novo mais tarde.} other {Não conseguimos conferir o convite agora. Tente de novo.}}',
    retry: 'Tentar de novo',
    signIn: 'Entrar',
  },
  /** A link that creates an account, opened in a browser already signed in (spec 0003, R2). */
  linkSession: {
    signedIn:
      'Este navegador já entrou no Arca como {email}. Este link cria outra conta, então saia desta conta primeiro.',
    signOut: 'Sair desta conta',
  },
  /** Sending invites and deciding on the accounts that accepted them (spec 0003, R2). */
  invites: {
    title: 'Convites',
    lead: 'Convide quem vai planejar a mudança com você. O convite vale por {hours} horas. Quando a pessoa aceitar, você confirma a conta dela aqui.',
    email: 'Email de quem você quer convidar',
    submit: 'Enviar convite',
    sending: 'Enviando…',
    sent: 'Convite enviado para {email}.',
    sendFailure:
      '{reason, select, account_unconfirmed {Sua conta está aguardando a confirmação de quem convidou você, então você não pode convidar ninguém por enquanto.} too_many_invites {Você já tem {max} convites abertos. Espere alguém aceitar ou um convite vencer.} email_unavailable {O Arca ainda não consegue mandar emails. Tente de novo mais tarde.} limited {Você mandou muitos convites hoje. Tente de novo amanhã.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} closed {O Arca ainda não abriu. Tente de novo mais tarde.} other {Não deu certo desta vez. Tente de novo.}}',
    listTitle: 'Seus convites',
    empty: 'Você ainda não mandou nenhum convite.',
    listFailure: 'Não conseguimos carregar seus convites agora.',
    retry: 'Tentar de novo',
    status:
      '{status, select, open {Esperando a pessoa aceitar, até {expires}} accepted {Aceito. Falta você confirmar} confirmed {Confirmado} other {}}',
    reviewTitle: 'Confirme a conta de {email}',
    reviewLead:
      'Confirme só se este email for mesmo de quem você convidou. Se não reconhecer, recuse: a conta é apagada.',
    noVault:
      'Essa pessoa ainda não criou a chave do cofre. Quando vocês compartilharem um documento pela primeira vez, o Arca pede para vocês conferirem juntos a impressão digital da chave dela.',
    confirm: 'Confirmar conta',
    decline: 'Recusar e apagar a conta',
    waiting: 'Confirme no seu dispositivo para continuar.',
    confirmed: 'Conta de {email} confirmada.',
    declined: 'Conta de {email} apagada.',
    decisionFailure:
      '{reason, select, cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} not_found {Esse convite não espera mais uma decisão. Atualize a página.} limited {Muitas tentativas. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
    signIn: 'Entre para ver seus convites.',
    addTitle: 'Adicionar {email} ao caso da família',
    addLead:
      'Assim essa pessoa participa do caso com você. Ela passa a cuidar dos próprios dados e decide quem vê.',
    addAs: 'Quem é essa pessoa?',
    addAsHint:
      'Se você já tinha cadastrado essa pessoa, escolha o nome dela. Os dados passam para ela, e o que você tinha compartilhado deixa de ser compartilhado.',
    addNew: 'Alguém que ainda não está no caso',
    addName: 'Nome dessa pessoa',
    addSubmit: 'Adicionar ao caso',
    adding: 'Adicionando ao caso…',
    inCase: '{email} participa do caso.',
    addFailure:
      '{reason, select, cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} case_exists {Essa pessoa já participa de outro caso no Arca.} case_limit {O caso já chegou ao limite de pessoas ou de participantes.} not_found {Não deu para adicionar essa pessoa ao caso. Atualize a página e tente de novo.} limited {Muitas tentativas. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
  },
  /** The family area (spec 0007, R2): the case's people, who sees what, invites and leaving. */
  family: {
    title: 'Área da família',
    signIn: 'Entre para ver a área da família.',
    loadFailure: 'Não conseguimos carregar a área da família agora.',
    retry: 'Tentar de novo',
    startLead:
      'Comece o caso da sua família. Depois você coloca as outras pessoas, e cada uma decide quem vê os dados dela.',
    lead: 'Estas são as pessoas do caso. Os dados de cada uma só aparecem para quem ela escolher.',
    yourName: 'Seu nome',
    yourNameHint: 'É assim que a família vai ver você no Arca.',
    start: 'Começar o caso',
    saving: 'Salvando…',
    waiting: 'Confirme no seu dispositivo para continuar.',
    failure:
      '{reason, select, not_found {Isso não está mais disponível. Atualize a página.} case_exists {Você já participa de um caso.} case_limit {O caso chegou ao limite: até {people} pessoas, das quais {max} no planejamento.} case_invalid {Isso não combina com o resto do caso. Confira e tente de novo.} cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} limited {Muitas alterações em pouco tempo. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
    peopleTitle: 'Pessoas do caso',
    peopleCount: '{count, plural, one {# pessoa no caso} other {# pessoas no caso}}',
    planning: '{count, plural, one {# entra no planejamento} other {# entram no planejamento}}',
    nextStep: 'Próximo passo',
    nextQuestionsMine:
      '{count, plural, =0 {O questionário monta o seu caso.} other {O questionário monta o seu caso e o de {names}.}}',
    nextQuestionsOthers: 'O questionário monta o caso de {names}.',
    nextResults: 'Veja as rotas que o Arca encontrou para quem entra no planejamento.',
    nextSuggestions:
      '{count, plural, one {Uma resposta dada por outra pessoa da família espera você conferir.} other {# respostas dadas por outras pessoas da família esperam você conferir.}}',
    reviewSuggestions: 'Revisar respostas',
    sections: {
      label: 'Partes da família',
      people: 'Pessoas',
      relationships: 'Vínculos',
      sharing: 'Quem vê o quê',
      invites: 'Convites',
      case: 'Caso',
      relationshipsHint: 'Para anotar um vínculo, abra a pessoa em Pessoas.',
      sharingLead:
        'Cada pessoa com conta decide quem vê os dados dela. Aqui você escolhe por quem você cuida.',
      change: 'Compartilhamento de {name}',
    },
    kept: 'Você cuida',
    back: 'Voltar para a família',
    close: 'Fechar',
    layout: {
      label: 'Como mostrar a família',
      tree: 'Ver em árvore',
      cards: 'Ver em cartões',
      list: 'Ver em lista',
    },
    tree: {
      members: 'Entram no planejamento',
      outside: 'Fora do planejamento',
      spouse: 'casamento',
      partner: 'união estável',
    },
    questions: 'Responder ao questionário',
    me: '{name} (você)',
    member: 'Entra no planejamento',
    relative: 'Parente fora do planejamento',
    hasAccount: 'Participante do caso',
    noAccount: 'Sem conta',
    sharedWithMe:
      '{count, plural, =0 {Você não vê os dados, as finanças nem a lista de documentos.} other {Você vê {what}.}}',
    scope:
      '{scope, select, profile {os dados} finances {as finanças} other {a lista de documentos}}',
    whoSees:
      'Quem vê os dados: {profile}. Quem vê as finanças: {finances}. Quem vê a lista de documentos: {checklist}.',
    nobody: 'só você',
    actions: {
      sharing: 'Compartilhamento',
      edit: 'Editar',
      handOver: 'Passar os cuidados',
      invite: 'Convidar',
      remove: 'Remover',
    },
    removeConfirm:
      'Remover {name} apaga do caso as respostas, as finanças e os vínculos dessa pessoa. Não dá para desfazer.',
    removeYes: 'Sim, remover',
    confirmNo: 'Cancelar',
    name: 'Nome',
    save: 'Salvar',
    membership: {
      label: 'Entra no planejamento',
      hint: 'Se desligar, a pessoa fica no caso só como parente, sem rotas próprias.',
    },
    sharing: {
      firstTitle: 'Quem pode ver os dados de {name}?',
      title: 'O que cada pessoa vê de {name}',
      lead: 'Ninguém vê nada até você marcar. Dá para mudar quando quiser.',
      profile: 'Dados pessoais, como estudos, trabalho e idiomas',
      finances: 'Finanças, como renda e bens',
      checklist: 'Lista de documentos, com o que já foi juntado (só para ver)',
      save: 'Salvar compartilhamento',
    },
    handOver: {
      legend: 'Quem vai cuidar dos dados de {name}?',
      hint: 'Essa pessoa passa a preencher os dados e a decidir quem vê. O que você tinha compartilhado deixa de ser compartilhado.',
      submit: 'Passar os cuidados',
    },
    add: {
      title: 'Adicionar pessoa',
      lead: 'Para crianças e parentes sem conta no Arca. Quem tem conta entra pelo convite.',
      submit: 'Salvar pessoa',
    },
    relation: {
      parentOf: 'Mãe ou pai de {name}',
      childOf: 'Filha ou filho de {name}',
      spouse: 'Casamento com {name}',
      partner: 'União estável com {name}',
    },
    relationships: {
      title: 'Vínculos',
      empty: 'Nenhum vínculo anotado ainda.',
      parent: '{from} é mãe ou pai de {to}',
      spouse: '{from} e {to} são casados',
      partner: '{from} e {to} vivem em união estável',
      remove: 'Remover',
      addTitle: 'Anotar um vínculo de {name}',
      kind: 'Vínculo',
      to: 'Com quem',
      pick: 'Escolha a pessoa',
      choice: {
        parentOf: '{name} é mãe ou pai de',
        childOf: '{name} é filha ou filho de',
        spouse: '{name} é casada ou casado com',
        partner: '{name} vive em união estável com',
      },
      add: 'Anotar vínculo',
      notKept: 'Escolha pelo menos uma pessoa de quem você cuida.',
    },
    invites: {
      title: 'Convites',
      lead: 'Quem tem conta no Arca preenche os próprios dados. Convide pelo email na tela de convites. Quando a pessoa aceitar, confirme a conta e adicione ao caso.',
      status:
        '{status, select, open {Convite enviado, esperando a pessoa aceitar} accepted {Aceito, falta você confirmar} confirmed {Confirmado, falta adicionar ao caso} member {Participa do caso} other {}}',
      link: 'Abrir os convites',
      empty: 'Nenhum convite enviado ainda.',
      loadFailure: 'Não conseguimos carregar os convites agora. Tente de novo daqui a pouco.',
      filter: {
        label: 'Mostrar convites',
        all: 'Todos',
        waiting: 'Esperando',
        member: 'Participantes',
      },
      more: 'Mostrar mais',
      shown: '{shown} de {total}',
    },
    leave: {
      title: 'Sair do caso',
      lead: 'Ao sair, você e as pessoas de quem você cuida saem do caso, com as respostas e as finanças. Se você for a última pessoa com conta, o caso é apagado.',
      confirm:
        'Sair apaga do caso você e as pessoas de quem você cuida, com as respostas e as finanças. Não dá para desfazer.',
      yes: 'Sim, sair do caso',
      submit: 'Sair do caso',
    },
    /** The admin role (ADR-0027): shown and changed only by admins. */
    admin: {
      badge: 'Administrador',
      grant: 'Tornar administrador',
      grantConfirm:
        '{name} vai poder aprovar e recusar as regras que o Arca usa nas análises, e também tornar outras pessoas do caso administradoras ou tirar esse papel delas. Você confirma com a sua chave de acesso.',
      grantYes: 'Sim, tornar administrador',
      remove: 'Tirar o papel de administrador',
      removeConfirm:
        '{name} deixa de ver a área Regras e não aprova mais regras. As decisões que essa pessoa já tomou continuam valendo.',
      removeYes: 'Sim, tirar o papel de administrador',
      failure:
        '{reason, select, not_found {Essa pessoa não está mais no caso. Atualize a página.} not_admin {Você não é mais administrador.} owner_list_admin {Essa pessoa é administradora fixa e não perde o papel pelo app.} step_up_required {A confirmação com a chave de acesso venceu. Tente de novo.} cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} limited {Muitas tentativas em pouco tempo. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} closed {O Arca ainda não abriu. Tente de novo mais tarde.} other {Não deu certo desta vez. Tente de novo.}}',
    },
    news: {
      title: 'Novidades na família',
      joined: '{name} entrou no caso.',
      granted:
        '{scope, select, profile {Agora você vê os dados de {name}.} finances {Agora você vê as finanças de {name}.} other {Agora você vê a lista de documentos de {name}.}}',
      revoked:
        '{scope, select, profile {Você não vê mais os dados de {name}.} finances {Você não vê mais as finanças de {name}.} other {Você não vê mais a lista de documentos de {name}.}}',
      decide:
        'Em Compartilhamento, escolha o que a pessoa que entrou pode ver das pessoas de quem você cuida.',
      done: 'Entendi',
    },
  },
  /** The guided questions (spec 0007, R4): one step at a time, "Não sei" always allowed. */
  questions: {
    title: 'Questionário',
    lead: 'Responda no seu ritmo. Cada etapa fica salva quando você avança, e “Não sei” sempre vale.',
    signIn: 'Entre para responder às perguntas.',
    noCase: 'Comece o caso na área da família para responder às perguntas.',
    noneKept: 'Você ainda não cuida dos dados de ninguém no caso.',
    backToRoutes: 'Voltar para as rotas',
    loadFailure: 'Não conseguimos carregar as perguntas agora.',
    retry: 'Tentar de novo',
    person: 'Respostas de',
    forOther:
      'Você está respondendo por {name}. Onde {name} ainda não respondeu, sua resposta já conta nos resultados. Onde já respondeu, ela vira uma sugestão, e {name} decide se aceita.',
    answeredBy: 'Respondida por {name}',
    answeredByYou: 'Respondida por você',
    waiting: '{count, plural, one {# resposta para conferir} other {# respostas para conferir}}',
    suggestion: {
      from: 'Sugestão de {name}',
      legend: 'Sugestão de {name}: {question}',
      stale: 'Esta sugestão não cabe mais na pergunta. Recuse para tirá-la daqui.',
      accept: 'Aceitar',
      decline: 'Recusar',
      accepted: 'Sugestão aceita. A resposta agora é sua.',
      declined: 'Sugestão recusada. Sua resposta continua valendo.',
    },
    proposal: {
      open: 'Sua sugestão está com {name}, que decide se aceita.',
      accepted: '{name} aceitou sua sugestão.',
      declined: '{name} recusou sua sugestão e manteve a própria resposta.',
      superseded: '{name} respondeu esta pergunta por conta própria.',
      withdraw: 'Retirar minha sugestão',
      withdrawn: 'Sugestão retirada.',
    },
    stepsTitle: 'Etapas',
    steps: {
      basics: 'Dados básicos',
      studies: 'Estudos e idiomas',
      work: 'Trabalho',
      finances: 'Finanças',
      history: 'Histórico de imigração',
      family: 'Família',
    },
    progress: '{answered} de {total} respondidas',
    stepProgress: '{answered}/{total}',
    stepOption: 'Etapa {position} de {steps} · {step} ({answered}/{total})',
    position: 'Etapa {position} de {steps} · {answered} de {total} respondidas',
    previous: 'Voltar',
    next: 'Salvar e ir para {step}',
    save: 'Salvar',
    saved: 'Respostas salvas.',
    back: 'Voltar para a área da família',
    unknown: 'Não sei',
    yes: 'Sim',
    no: 'Não',
    pick: 'Escolha uma opção',
    list: {
      add: '+ {question, select, citizenships {Adicionar cidadania} qualifications {Adicionar curso} languages {Adicionar idioma} workPeriods {Adicionar trabalho} registrations {Adicionar registro} jobOffers {Adicionar oferta} incomes {Adicionar renda} assets {Adicionar bem} residencePeriods {Adicionar país} immigrationHistory {Adicionar visto ou ocorrência} other {Adicionar}}',
      none: '{question, select, citizenships {Nenhuma cidadania} qualifications {Nenhum curso} languages {Nenhum idioma} workPeriods {Nunca trabalhou} registrations {Não tem registro} jobOffers {Não tem oferta} incomes {Não tem renda} residencePeriods {Nenhum país} immigrationHistory {Nunca teve} other {Nenhum}}',
      or: 'ou',
      change: 'Mudar',
      edit: 'Editar',
      editItem: 'Editar {item}',
      done: 'Pronto',
      remove: 'Remover',
      item: '{question, select, citizenships {Cidadania} qualifications {Curso} languages {Idioma} workPeriods {Trabalho} registrations {Registro} jobOffers {Oferta} incomes {Renda} assets {Bem} residencePeriods {País} immigrationHistory {Ocorrência} other {Item}} {number}',
    },
    summary: {
      date: '{date, select, none {{field, select, lost {ainda tem} sold {ainda tem} other {{question, select, workPeriods {até hoje} residencePeriods {até hoje} other {ainda juntos}}}}} other {{field, select, acquired {desde {date}} start {desde {date}} since {desde {date}} operatingSince {desde {date}} lost {perdeu em {date}} end {até {date}} completed {concluiu em {date}} sold {vendeu em {date}} valuedAt {em {date}} other {em {date}}}}}',
    },
    languagePicker: {
      common: 'Mais comuns',
      search: 'Buscar idioma',
      none: 'Nenhum idioma com esse nome',
      clear: 'Limpar o idioma',
      close: 'Fechar a lista de idiomas',
    },
    date: {
      year: 'Ano',
      month: 'Mês',
      day: 'Dia',
      anyMonth: 'Não sei o mês',
      anyDay: 'Não sei o dia',
      yearFormat: 'Use os quatro números do ano, como 1985.',
      months:
        '{month, select, 01 {janeiro} 02 {fevereiro} 03 {março} 04 {abril} 05 {maio} 06 {junho} 07 {julho} 08 {agosto} 09 {setembro} 10 {outubro} 11 {novembro} 12 {dezembro} other {}}',
      none: '{question, select, workPeriods {Ainda trabalha aqui} residencePeriods {Ainda mora lá} other {{field, select, lost {Ainda tem} end {Ainda estão juntos} sold {Ainda tem} other {Nunca}}}}',
    },
    amount: 'Valor',
    currency: 'Moeda',
    formerCountries: 'Países que não existem mais',
    fields: {
      country:
        '{question, select, qualifications {País da escola} registrations {País do registro} other {País}}',
      acquired: 'Desde quando',
      lost: 'Até quando',
      basis: '{question, select, residencePeriods {Situação no país} other {Como conseguiu}}',
      language: 'Idioma',
      level: '{question, select, qualifications {Tipo de curso} other {Nível}}',
      status: 'Situação',
      sector: 'Área',
      temporary: 'É um trabalho temporário?',
      kind: 'Tipo',
      monthly: 'Quanto por mês',
      sourceCountry: 'País de onde vem',
      value: 'Quanto vale',
      valuedAt: 'Data desse valor',
      liquid: 'É fácil de transformar em dinheiro?',
      sold: 'Quando vendeu',
      share: 'Parte dessa pessoa (%)',
      date: 'Quando',
      start: 'Desde quando',
      end: 'Até quando',
      parentKind: 'Filiação',
      custody: 'Guarda',
      custodyStart: 'Guarda desde quando',
      label: 'Nome para reconhecer este trabalho (opcional)',
      occupation: 'Ocupação',
      relation: 'Forma de trabalho',
      capacity: 'Cargo de chefia',
      fullTime: 'É em tempo integral?',
      employerCountry: 'País da empresa ou do cliente',
      workplaceCountry: 'País de onde trabalha',
      field: 'Área de formação',
      completed: 'Quando concluiu',
      since: 'Desde quando',
      annualSalary: 'Salário bruto por ano',
      sponsored: 'A empresa vai patrocinar o visto?',
      operatingSince: 'Funciona desde quando',
      employees: 'Quantos funcionários tem',
      business: 'Qual das suas empresas',
    },
    /** A field's label where one question needs other words than the rest. */
    fieldFor: {
      assets: {
        country: 'País da sede da empresa',
      },
    },
    business: {
      option:
        'Empresa {number}{country, select, none {} other { · {country}}}{since, select, none {} other { · desde {since}}}',
      noneOwned:
        'Para ligar este trabalho à sua empresa, anote a empresa em Finanças, na pergunta sobre bens.',
      forOther: 'Quem cuida dos dados de {name} liga este trabalho à empresa depois.',
    },
    labelHint:
      'Só aparece para quem vê os dados desta pessoa, como “Hospital” ou “Cliente dos EUA”.',
    occupationPicker: {
      search: 'Buscar ocupação',
      none: 'Nenhuma ocupação com esse nome',
      clear: 'Limpar a ocupação',
      close: 'Fechar a lista de ocupações',
    },
    studyFieldPicker: {
      search: 'Buscar área de formação',
      none: 'Nenhuma área com esse nome',
      clear: 'Limpar a área de formação',
      close: 'Fechar a lista de áreas de formação',
    },
    choice: {
      citizenshipBasis:
        '{value, select, birth {Nascimento} descent {Descendência} naturalization {Naturalização} marriage {Casamento} investment {Investimento} other {Outro jeito}}',
      qualificationLevel:
        '{value, select, 0 {Educação infantil} 1 {Ensino fundamental, anos iniciais} 2 {Ensino fundamental, anos finais} 3 {Ensino médio técnico} 4 {Curso técnico depois do ensino médio} 5 {Curso superior de curta duração} 6 {Graduação: bacharelado, licenciatura ou tecnólogo} 7 {Pós-graduação: especialização, MBA ou mestrado} 8 {Doutorado} other {}}',
      qualificationStatus:
        '{value, select, completed {Concluído} studying {Em andamento} incomplete {Não concluído} other {}}',
      educationLevel:
        '{value, select, 0 {Educação infantil} 1 {Ensino fundamental, anos iniciais} 2 {Ensino fundamental, anos finais} 3 {Ensino médio} 4 {Curso técnico depois do ensino médio} 5 {Curso superior de curta duração} 6 {Graduação: bacharelado, licenciatura ou tecnólogo} 7 {Pós-graduação: especialização, MBA ou mestrado} 8 {Doutorado} other {}}',
      languageLevel:
        '{value, select, A1 {A1, iniciante} A2 {A2, básico} B1 {B1, intermediário} B2 {B2, intermediário avançado} C1 {C1, avançado} C2 {C2, domínio pleno} native {Língua materna} other {}}',
      isicSection:
        '{value, select, A {Agropecuária, florestas e pesca} B {Mineração e extração} C {Indústria} D {Eletricidade e gás} E {Água, esgoto e resíduos} F {Construção} G {Comércio e conserto de veículos} H {Transporte, armazenagem e correio} I {Hotelaria e alimentação} J {Informação e comunicação} K {Finanças e seguros} L {Imóveis} M {Atividades profissionais, científicas e técnicas} N {Serviços administrativos} O {Administração pública e defesa} P {Educação} Q {Saúde e assistência social} R {Artes, cultura, esporte e lazer} S {Outros serviços} T {Serviço doméstico} U {Organismos internacionais} other {}}',
      incomeKind:
        '{value, select, active {De trabalho, como salário ou serviços} passive {Sem trabalhar, como aluguel, aposentadoria ou rendimentos} other {}}',
      assetKind:
        '{value, select, cash {Dinheiro em conta} investment {Investimentos} real_estate {Imóvel} business {Empresa ou participação} retirement {Previdência} vehicle {Veículo} other {Outro bem}}',
      immigrationEvent:
        '{value, select, visa_refusal {Visto negado} entry_refusal {Entrada negada na fronteira} overstay {Ficou além do prazo permitido} removal {Deportação} visa_granted {Visto concedido} residence_granted {Residência concedida} other {}}',
      parentKind: '{value, select, biological {Biológica} adoptive {Adotiva} other {}}',
      custody:
        '{value, select, full {Guarda total} shared {Guarda compartilhada} none {Sem guarda} other {}}',
      workRelation:
        '{value, select, employee {Com carteira ou contrato de trabalho} contractor {Prestando serviço (PJ, freelancer ou autônomo para uma empresa)} self_employed {Por conta própria, para vários clientes} owner {Na própria empresa, como dono ou sócio} other {}}',
      workCapacity:
        '{value, select, executive {Diretoria ou alta gestão} manager {Gerência ou coordenação de equipe} other {Sem cargo de chefia}}',
      residenceBasis:
        '{value, select, citizen {Com cidadania do país} permanent_residence {Com residência permanente} temporary_residence {Com visto ou residência temporária} other {Outra situação, como turista}}',
    },
    asked: {
      birthDate: 'Quando {name} nasceu?',
      citizenships: 'Quais cidadanias {name} tem ou já teve?',
      residenceCountry: 'Em que país {name} mora hoje?',
      educationLevel: 'Qual o maior nível de estudo que {name} concluiu?',
      studying: '{name} está estudando agora?',
      languages: 'Que idiomas {name} fala?',
      qualifications: 'Que cursos técnicos ou superiores {name} fez?',
      workPeriods: 'Onde {name} trabalha ou já trabalhou?',
      registrations: '{name} tem registro em conselho ou ordem profissional?',
      jobOffers: '{name} tem oferta de emprego em outro país?',
      incomes: 'De onde vem a renda de {name}?',
      dependsOn: '{name} depende do dinheiro de alguém do caso?',
      residencePeriods: 'Em quais países {name} já morou?',
      assets: 'Quais bens {name} tem?',
      allAssets: 'Todos os bens de {name} estão anotados?',
      immigrationHistory: '{name} já teve visto, residência ou algum problema com imigração?',
      allSpouses: 'Todos os casamentos de {name} estão anotados, inclusive os que acabaram?',
      allPartners: 'Todas as uniões estáveis de {name} estão anotadas?',
      allChildren: 'Todos os filhos de {name} estão anotados?',
      allParents: 'Todos os pais de {name} estão anotados?',
      relationships: 'Conte um pouco mais sobre os vínculos de {name}',
    },
    hint: {
      birthDate: 'Se não souber o dia, preencha só o mês e o ano, ou só o ano.',
      citizenships: 'Inclua também uma cidadania que perdeu ou renunciou.',
      educationLevel:
        'Conta só o que terminou. Se largou a faculdade, marque o ensino médio e anote o curso logo abaixo.',
      studying: 'Conta curso técnico, faculdade ou pós.',
      languages: 'Inclua a língua materna.',
      incomes: 'Uma fonte por vez, com o valor que entra por mês.',
      assets: 'Contas, investimentos, imóveis, empresa, previdência e veículos.',
      qualifications:
        'Um curso por vez, incluindo os que não terminou ou ainda está fazendo. O país é o da escola.',
      registrations: 'Como CRM, CREA ou OAB. Um registro por país.',
      workPeriods:
        'Anote o trabalho atual e os anteriores, um por vez. Algumas rotas pedem anos de experiência ou um tempo mínimo na mesma empresa.',
      jobOffers:
        'Se souber, anote a ocupação, o salário por ano e se a empresa vai patrocinar o visto. Algumas rotas exigem um salário a partir de certo valor ou o patrocínio da empresa. O salário aparece para quem vê os dados pessoais desta pessoa.',
      residencePeriods:
        'Anote cada país, incluindo o país onde mora hoje, e cada mudança de situação no mesmo país. Algumas rotas pedem anos de residência legal.',
      immigrationHistory: 'Vistos e residências concedidos também contam.',
      relationships: 'Para incluir ou tirar um vínculo, use a área da família.',
    },
    related:
      '{question, select, allSpouses {No caso até agora: casamento com {names}.} allPartners {No caso até agora: união estável com {names}.} other {No caso até agora: {names}.}}',
    relatedNone:
      '{question, select, allSpouses {Nenhum casamento anotado ainda.} allPartners {Nenhuma união estável anotada ainda.} allChildren {Nenhum filho anotado ainda.} other {Ninguém anotado como pai ou mãe ainda.}}',
    complete: {
      yes: '{question, select, allPartners {Sim, todas} other {Sim, todos}}',
      nobody:
        '{question, select, allSpouses {Nunca se casou} allPartners {Nunca teve união estável} allChildren {Não tem filhos} other {Não há ninguém para anotar}}',
      no: '{question, select, allPartners {Pode faltar alguma} other {Pode faltar algum}}',
    },
    /** Questions about unions and own children of someone too young for them (ADR-0036). */
    later: {
      title: 'Casamentos, uniões e filhos de {name}',
      body: '{name} tem menos de {age} anos, então estas perguntas só contam no progresso depois de respondidas. Algumas rotas só confirmam {name} como dependente com essas respostas.',
    },
    people: {
      some: 'Sim, de alguém',
      nobody: 'Não depende de ninguém',
    },
    noRelationships: 'Nenhum vínculo anotado ainda.',
    relation: {
      spouse: 'Casamento com {name}',
      partner: 'União estável com {name}',
      parentOf: 'Mãe ou pai de {name}',
      childOf: 'Filha ou filho de {name}',
    },
    failure:
      '{reason, select, case_invalid {Alguma resposta não ficou certa. Confira e tente de novo.} not_found {Isso não está mais disponível. Atualize a página.} case_limit {O caso chegou a um limite. Tire algo antes de incluir mais.} limited {Muitas alterações em pouco tempo. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
  },
  /** The family told in the member's own words, as a draft to review (spec 0008, R4). */
  /** The family brief's screen (ADR-0043), and the draft of facts read from it (spec 0008). */
  intake: {
    title: 'Relato da família',
    open: 'Abrir o relato da família',
    signIn: 'Entre para escrever o relato da sua família.',
    loadFailure: 'Não conseguimos carregar o relato agora.',
    noCase: 'Comece o caso na área da família. Depois volte para escrever o relato.',
    lead: 'Conte quem vocês são, o que fazem e o que querem do novo país. O Arca guarda o relato, e só você lê.',
    label: 'O relato da sua família',
    placeholder:
      'Por exemplo: somos quatro. Sou médico, nasci em 1985, e minha esposa é engenheira. Temos dois filhos, de 8 e 11 anos. Pensamos em abrir um negócio da família em Portugal ou na Espanha. Queremos morar perto do mar. Dá para vender o apartamento e mudar em até dois anos.',
    count: '{count, number} de {max, number} caracteres',
    submit: 'Salvar o relato',
    saving: 'Salvando o relato…',
    saved: 'Relato salvo.',
    savedAt: 'salvo em {when}',
    unsaved: 'alterações ainda não salvas',
    deleting: 'Apagando o relato…',
    deleted: 'Relato apagado.',
    briefFailure:
      '{reason, select, not_found {Comece o caso na área da família antes de salvar o relato.} limited {Muitas alterações em pouco tempo. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
    facts: 'Pedir ao Arca os fatos do relato',
    report: 'Pedir o relatório da família',
    factsNeedSave: 'Salve o relato para o Arca ler a versão nova.',
    drafting: 'Lendo o seu relato…',
    failure:
      '{reason, select, not_found {Comece o caso na área da família antes de pedir os fatos.} intake_unavailable {A leitura do relato não está disponível agora. Você pode seguir pelo questionário.} intake_timeout {A leitura demorou demais. Tente de novo, talvez com um relato mais curto.} intake_unparsable {Não deu para tirar fatos desse relato. Tente escrever de outro jeito.} limited {Você já pediu os fatos muitas vezes. Espere um pouco ou tente de novo amanhã.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
    asideLabel: 'Como escrever e quem lê',
    what: {
      title: 'O que vale contar',
      who: 'Quem vai: idades, casamentos, filhos, pais que dependem de vocês.',
      work: 'O que cada um faz: profissão, estudos, empresa própria.',
      wishes: 'O que vocês querem: país, cidade, abrir um negócio, estudar.',
      limits: 'O que vocês não aceitam de jeito nenhum.',
      money: 'Com quanto dinheiro contam e de onde ele vem.',
      timing: 'Quando querem ir e quem vai primeiro.',
    },
    tip: 'Para quem ainda não está no caso, escreva “minha esposa” ou “meu filho mais velho” em vez do nome. Assim o nome não sai do Arca. Não escreva números de documentos nem de contas: o relato fica guardado como você escreveu.',
    vendor:
      'Ao pedir os fatos ou um relatório, uma cópia do relato vai para o Claude, a IA da Anthropic, com os nomes de quem está no caso, emails e números como CPF e telefone trocados por marcadores. A Anthropic não usa o texto para treinar a IA. A cópia dos fatos é apagada em até 30 dias, salvo as exceções dos termos dela; a do relatório fica pelo menos 30 dias, para uma revisão automática de segurança, e depois é apagada.',
    privacyTitle: 'Quem lê o relato',
    privacy:
      'O relato fica guardado no Arca e, no app, só você lê: nem as outras pessoas do caso nem os administradores têm acesso. Você apaga quando quiser.',
    delete: 'Apagar o relato',
    deleteConfirm: 'Apagar o relato? Não dá para desfazer.',
    deleteYes: 'Apagar',
    deleteNo: 'Manter',
    confirm: {
      title: 'Confirmar os dados',
      body: 'O questionário confirma e completa o que o relato deixa em aberto, como datas e cidadanias.',
    },
    reviewLead:
      'Confira o que o Arca entendeu e desmarque o que estiver errado. Nada vai para o caso antes de você salvar.',
    empty:
      'O relato não trouxe nada novo para o caso. Conte com mais detalhes ou siga pelo questionário.',
    unnamed:
      '{role, select, self {Pessoa nova (você)} spouse {Pessoa nova (cônjuge)} partner {Pessoa nova (companheiro ou companheira)} child {Pessoa nova (filho ou filha)} parent {Pessoa nova (pai ou mãe)} grandparent {Pessoa nova (avô ou avó)} sibling {Pessoa nova (irmão ou irmã)} other {Pessoa nova}}',
    choice: {
      legend: 'Incluir essa pessoa no caso?',
      keep: 'Sim, é alguém novo',
      drop: 'Não, já está no caso ou o Arca entendeu errado',
    },
    nameHint: 'Como a família chama essa pessoa. O nome fica só no Arca.',
    whole: {
      citizenships: 'Essas são todas as cidadanias de {name}: {list}',
      languages: 'Esses são todos os idiomas de {name}: {list}',
    },
    wholeHint: 'Se a lista estiver incompleta, deixe desmarcado. Ela fica para o questionário.',
    save: 'Salvar no caso',
    needNames: 'Dê um nome a cada pessoa nova para salvar.',
    saveFailure:
      '{reason, select, case_invalid {Alguma coisa não combina com o que o caso já tem. O que já foi salvo continua no caso. Termine pelo questionário.} case_limit {O caso chegou a um limite. Tire alguém na área da família e tente de novo.} not_found {Isso não está mais disponível. Atualize a página.} cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} limited {Muitas alterações em pouco tempo. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
    restart: 'Voltar ao relato',
    toQuestions: 'Ir para o questionário',
  },
  feudoImport: {
    title: 'Importar do Feudo',
    lead: 'Traga seus saldos e a média das suas rendas. Nada é salvo antes de você conferir.',
    open: 'Importar do Feudo',
    offer: 'Tem seus saldos no Feudo? Traga o resumo em vez de digitar.',
    signIn: 'Entre para importar o resumo do Feudo.',
    noCase: 'Comece o caso da família antes de importar.',
    loadFailure: 'Não foi possível carregar o seu caso.',
    retry: 'Tentar de novo',
    back: 'Voltar ao questionário',
    pick: {
      title: 'Escolha o arquivo',
      how: 'No Feudo, use “Baixar resumo para o Arca” e escolha aqui o arquivo baixado.',
      label: 'Escolher o arquivo do Feudo',
      unavailable: 'Este aparelho não consegue escolher arquivos.',
      privacy:
        'O arquivo é aberto aqui no seu aparelho. Os nomes de bancos e contas não são enviados nem guardados.',
      another: 'Escolher outro arquivo',
      reading: 'Lendo o arquivo…',
    },
    refusal: {
      not_summary:
        'Este não é um resumo do Feudo. Baixe o arquivo pelo botão “Baixar resumo para o Arca”.',
      unsupported_version: 'Este resumo é de uma versão que o Arca ainda não lê. Nada foi salvo.',
      invalid: 'O arquivo está incompleto ou foi alterado. Baixe um novo no Feudo.',
    },
    generatedAt: 'Arquivo gerado em {date}.',
    positions: 'Saldos e investimentos',
    noPositions: 'O arquivo não tem saldos.',
    incomes: 'Rendas, média por mês',
    noIncomes: 'O arquivo não tem rendas.',
    account: 'Conta {number}',
    kind: '{value, select, cash {Dinheiro em conta} investment {Investimento} other {}}',
    readOn: 'Lido no banco em {date}',
    joint: 'Conta conjunta',
    months: 'Média de {count, plural, one {# mês} other {# meses}}: {months}',
    category: {
      salary: 'Salário',
      selfEmployed: 'Trabalho autônomo',
      profitDistribution: 'Distribuição de lucros',
      benefits: 'Benefícios',
      yields: 'Rendimentos',
      rentReceived: 'Aluguéis recebidos',
      other: 'Outras rendas',
    },
    status: {
      new: 'Nova',
      update: 'Atualiza o que você importou antes',
      unchanged: 'Igual à última importação',
      edited:
        'Esta linha mudou no caso desde a última importação. Ela fica como está, a não ser que você escolha outra coisa.',
      unmatched:
        'A renda que veio desta linha mudou ou saiu do caso. Escolha o que fazer com o valor do arquivo.',
      older: 'Este arquivo é mais antigo que o da última importação.',
      unsupported: 'O Arca não trabalha com esta moeda. A linha fica de fora.',
    },
    stale: 'O Feudo não lê este banco desde {date}. A média das rendas pode estar baixa.',
    jointIncomes:
      'O arquivo tem conta conjunta. Nas rendas, o que caiu nela conta inteiro, mesmo o que a outra pessoa depositou. Ajuste o valor se for o caso.',
    proposedByOther:
      'Outra pessoa respondeu sobre suas rendas no questionário. Se você salvar uma renda aqui, essa resposta deixa de valer.',
    action: 'O que fazer',
    choose: 'Escolha',
    addAsset: 'Adicionar como bem novo',
    updateAsset: 'Atualizar: {kind} de {value}, em {date}',
    addIncome: 'Adicionar como renda nova',
    replaceIncome: 'Substituir: {kind}, {value} por mês ({country})',
    skip: 'Deixar de fora',
    share: 'Sua parte (%)',
    shareHint: 'Quanto deste saldo é seu, de 0 a 100.',
    liquid: 'Dá para usar logo?',
    yes: 'Sim',
    no: 'Não',
    unknown: 'Não sei',
    incomeKind: 'Tipo de renda',
    active: 'Renda de trabalho',
    passive: 'Renda passiva',
    monthly: 'Valor por mês (R$)',
    fileAverage: 'Média no arquivo: {value}',
    country: 'De que país vem',
    current: {
      title: 'Já no seu caso',
      assets: 'Bens em conta ou investidos',
      incomes: 'Rendas por mês',
      none: 'Nada anotado.',
      asset: '{kind}: {value}, em {date}',
      income: '{kind}: {value} ({country})',
    },
    summary: {
      title: 'Para salvar',
      count:
        '{count, plural, =0 {Nenhuma linha marcada.} one {# linha marcada.} other {# linhas marcadas.}}',
      undecided:
        '{count, plural, one {Falta escolher o que fazer com # linha.} other {Falta escolher o que fazer com # linhas.}}',
    },
    save: 'Salvar no meu caso',
    saving: 'Salvando…',
    saved: {
      title: 'Salvo no seu caso',
      body: '{count, plural, one {# linha entrou no caso.} other {# linhas entraram no caso.}} As rotas já leem os valores novos.',
      results: 'Ver as rotas',
      questions: 'Ver no questionário',
    },
    failure:
      '{reason, select, case_invalid {O caso mudou desde a conferência. Escolha o arquivo de novo para ver como está agora.} not_found {Isso não está mais disponível. Atualize a página.} case_limit {O caso chegou ao limite de bens ou rendas, ou as partes de um bem passam de 100%. Confira e tente de novo.} limited {Muitas alterações em pouco tempo. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
  },
  /** The case read back in plain sentences, each opening its question (spec 0007, R5). */
  playback: {
    title: 'Resumo do caso',
    show: 'Ver o resumo do caso',
    hide: 'Voltar às perguntas',
    lead: 'É assim que o Arca entendeu o caso. Toque numa frase para corrigir a resposta.',
    loadFailure: 'Não conseguimos carregar o resumo agora.',
    relationships: 'Vínculos',
    assets: 'Bens',
    empty: 'Nada anotado ainda.',
    sentence: {
      profileHidden: 'Os dados pessoais de {person} não foram compartilhados com você.',
      financesHidden: 'As finanças de {person} não foram compartilhadas com você.',
      unanswered: 'Ainda sem resposta: {question}',
      born: 'Nascimento de {person}: {date}{age}.',
      citizenship: 'Cidadania de {person}: {country}{details}.',
      noCitizenship: 'Cidadania de {person}: nenhuma.',
      residence: 'País onde {person} mora: {country}.',
      education: 'Estudos de {person}: {level}.',
      studying: '{person} {studying, select, yes {está} other {não está}} estudando agora.',
      language: 'Idioma de {person}: {language} ({level}).',
      noLanguage: 'Idiomas de {person}: nenhum.',
      jobOffer: 'Oferta de emprego para {person}: {country}, na área de {sector}{details}.',
      noJobOffer: 'Ofertas de emprego para {person}: nenhuma.',
      workPeriod: 'Trabalho de {person}{label}: {occupation}{details}.',
      noWorkPeriod: 'Trabalhos de {person}: nenhum anotado.',
      qualification: 'Formação de {person}{field} ({level}){details}.',
      noQualification: 'Formações de {person}: nenhuma.',
      registration: 'Registro profissional de {person}: {occupation}{details}.',
      noRegistration: 'Registros profissionais de {person}: nenhum.',
      immigrationEvent: 'Imigração de {person}: {event}, {country}{date}.',
      residencePeriod: 'Residência de {person}: {country}{basis}{time}.',
      noResidencePeriod: 'Países onde {person} morou: nenhum anotado.',
      noImmigrationEvent: 'Imigração de {person}: nenhum visto, residência ou problema.',
      dependsOn: '{person} depende do dinheiro de {people}.',
      independent: '{person} não depende do dinheiro de ninguém do caso.',
      recordedInFull:
        '{marker, select, spouses {Todos os casamentos de {person} estão anotados.} partners {Todas as uniões estáveis de {person} estão anotadas.} children {Todos os filhos de {person} estão anotados.} parents {Todos os pais de {person} estão anotados.} other {Todos os bens de {person} estão anotados.}}',
      income:
        'Renda de {person}: {amount} por mês, {income, select, active {de trabalho} other {de aluguel, aposentadoria ou rendimentos}} ({country}).',
      noIncome: 'Renda de {person}: nenhuma.',
      couple:
        '{first} e {second} {couple, select, spouse {são casados} other {vivem em união estável}}{start}.',
      coupleEnded:
        '{first} e {second} {couple, select, spouse {foram casados} other {viveram em união estável}}{start} até {end}.',
      parent: '{parent} é mãe ou pai de {child}{since}{details}.',
      asset: '{asset} de {owners}: {value} em {valuedAt}{liquid}{sold}{business}.',
    },
    part: {
      age: ' ({min, plural, =0 {menos de 1 ano} one {# ano} other {# anos}})',
      ageRange: ' ({min} ou {max, plural, one {# ano} other {# anos}})',
      basis:
        ', {basis, select, birth {por nascimento} descent {por descendência} naturalization {por naturalização} marriage {por casamento} investment {por investimento} other {por outro motivo}}',
      since: ', desde {date}',
      until: ', até {date}',
      in: ', em {date}',
      startSince: ' desde {date}',
      from: ' de {date}',
      custodySince: ', guarda desde {date}',
      temporary: ', temporária',
      offerOccupation: ', ocupação: {occupation}',
      salary: ', salário de {amount} por ano',
      sponsored:
        ', {sponsored, select, yes {com patrocínio da empresa para o visto} other {sem patrocínio da empresa para o visto}}',
      label: ' ({label})',
      noOccupation: 'ocupação não informada',
      noLevel: 'nível não informado',
      field: ' em {field}',
      issuedIn: ', país: {country}',
      completed: ', concluída em {date}',
      status: '{status, select, studying {, em andamento} incomplete {, não concluída} other {}}',
      relation:
        ', {relation, select, employee {com carteira ou contrato de trabalho} contractor {prestando serviço} self_employed {por conta própria} owner {na própria empresa} other {}}',
      capacity:
        ', {capacity, select, executive {na diretoria} manager {em cargo de gerência} other {sem cargo de chefia}}',
      fullTime: ', {fullTime, select, yes {em tempo integral} other {em tempo parcial}}',
      employerCountry: ', empresa ou cliente: {country}',
      workplaceCountry: ', local de trabalho: {country}',
      between: ', de {start} a {end}',
      startedIn: ', começou em {date}',
      current: ', trabalho atual',
      atOwnBusiness: ', na empresa listada nos bens',
      businessCountry: ', sede: {country}',
      operatingSince: ', funcionando desde {date}',
      employees:
        ', {employees, plural, =0 {sem funcionários} one {# funcionário} other {# funcionários}}',
      residenceBasis:
        ', {basis, select, citizen {com cidadania} permanent_residence {com residência permanente} temporary_residence {com visto ou residência temporária} other {em outra situação}}',
      sinceToday: ', desde {date} até hoje',
      untilToday: ', até hoje',
      parentKind: ', filiação {parentKind, select, biological {biológica} other {adotiva}}',
      custody:
        ', {custody, select, full {guarda total} shared {guarda compartilhada} other {sem guarda}}',
      owner: '{person} ({share}%)',
      sold: ', com venda em {date}',
      liquid:
        '{liquid, select, yes {, fácil de transformar em dinheiro} other {, difícil de transformar em dinheiro}}',
    },
  },
  /** The list of official sources under a rule, shared by the screens that show one. */
  sources: {
    label: 'Fontes',
    page: 'página {n}',
    verified: 'conferida em {date}',
  },
  /** The results screen (spec 0007, R6). */
  results: {
    routeOption: '{country} · {route}',
    principalApplicant: 'Requerente principal',
    title: 'Rotas para a família',
    lead: 'O Arca compara as regras de cada rota com o que está anotado no caso, usando as regras em vigor em {date}.',
    open: 'Ver as rotas para a família',
    addToPlan: 'Pôr no plano da família',
    signIn: 'Entre para ver as rotas para a família.',
    noCase: 'Comece o caso na área da família para ver as rotas.',
    loadFailure: 'Não conseguimos avaliar as rotas agora.',
    tooMany: 'Você abriu esta tela muitas vezes na última hora. Espere um pouco e tente de novo.',
    retry: 'Tentar de novo',
    back: 'Voltar para Comparar destinos',
    empty: 'Ainda não há rotas na base de conhecimento.',
    questionsTitle: 'Perguntas que mudam o resultado',
    questionsLead: 'Comece por estas, que mexem em mais rotas.',
    moreQuestions: '{count, plural, one {Mais # pergunta} other {Mais # perguntas}}',
    noQuestions: 'Nenhuma pergunta pendente muda o resultado agora.',
    later:
      '{count, plural, one {# pergunta sobre casamento, união ou filhos de quem tem menos de {age} anos ficou fora desta lista.} other {# perguntas sobre casamento, união ou filhos de quem tem menos de {age} anos ficaram fora desta lista.}} Algumas rotas só confirmam um dependente depois dessas respostas.',
    laterOpen: 'Ver no questionário',
    decides: '{n, plural, one {Pode mudar # resultado} other {Pode mudar # resultados}}',
    answer: 'Responder',
    askKeeper: 'Peça para quem cuida dos dados de {name} responder: {question}',
    askKeeperOf: 'Peça para quem cuida dos dados de {name} responder:',
    searchLabel: 'Buscar país ou rota',
    noMatch: 'Nenhuma rota combina com a busca.',
    listLabel: 'Rotas da família, com a situação de cada pessoa como requerente principal',
    /** The heading of each group of routes: where they stand for the family. */
    standing:
      '{standing, select, fits {Alguém da família atende aos requisitos objetivos} open {Falta informação para decidir} other {Não servem para a família hoje}} ({n})',
    openCell: '{route}, {name} como requerente principal:',
    routesTitle: 'Rotas por pessoa',
    detailTitle: 'Detalhes da rota',
    pickRoute: 'Escolha uma rota na lista para ver os detalhes.',
    unnamed: 'Ainda sem versão ativa, e por isso fora da lista: {routes}.',
    unnamedCountry: '{country} ({n, plural, one {# rota} other {# rotas}})',
    unnamedAdmin: 'Ver nas regras',
    principalTabs: 'Quem pede como requerente principal',
    principal: '{name} como requerente principal',
    familyTitle: 'Quem vai junto',
    totalTitle: 'Total em dinheiro',
    totalExtra: 'Pode haver mais {amount}.',
    totalExtraUnknown: 'Pode haver outros custos, de valor ainda indefinido.',
    totalHow:
      'Soma das taxas e dos valores exigidos, como um investimento, para esta família nesta rota. Não inclui câmbio, advogado nem viagem.',
    totalShort: '{amount}{more, select, yes { ou mais} other {}}',
    totalMaybeOnly: 'talvez haja custo',
    noCosts: 'Nenhum custo anotado nesta rota.',
    translatedNote: 'Textos traduzidos pelo Arca. Na dúvida, vale a fonte oficial.',
    showOriginal: 'Mostrar também o texto original em inglês',
    original: 'Original: {text}',
    durationsLead:
      'Cada prazo vale para uma etapa. Eles não somam: alguns são espera e outros são validade.',
    status:
      '{status, select, eligible {Elegível} unavailable {Indisponível} not_eligible {Não elegível} missing_information {Faltam informações} needs_assessment {Depende de critério subjetivo} pending_activation {Versão aguardando ativação} other {Situação desconhecida}}',
    stale:
      'Fonte desatualizada: alguma regra desta rota não foi conferida nos últimos {days} dias e precisa ser checada de novo.',
    closed: 'Rota encerrada: ela não aceita mais pedidos.',
    missingRates:
      '{n, plural, one {Falta a cotação} other {Faltam as cotações}} de {pairs}. O Arca ainda não tem cotações de moeda, então esta comparação fica em aberto.',
    ratePair: '{from} para {to}',
    missingDates: 'Ainda falta definir: {dates}.',
    newerVersion: 'Uma versão nova desta rota vale a partir de {date} e ainda aguarda ativação.',
    goWith: 'Dependentes: {names}',
    mayGoWith: 'Possíveis dependentes: {names}',
    nobodyWith: 'Nenhum dependente nesta rota.',
    unitOpen: 'Pode haver mais gente da família nesta rota que ainda não foi anotada.',
    details: 'Ver requisitos, custos e prazos',
    requirementsTitle: 'Requisitos',
    requirement: '{result, select, yes {Atende} no {Não atende} other {Ainda não dá para saber}}',
    assessmentsTitle: 'Critérios subjetivos',
    assessmentNote: 'Dependem de avaliação, não de um sim ou não.',
    costsTitle: 'Custos',
    cost: '{title}: {amount}',
    costFor: '{title} ({name}): {amount}',
    costMaybe: '(talvez se aplique)',
    amountRange: 'de {min} a {max}',
    amountFrom: 'a partir de {min}',
    amountUpTo: 'até {max}',
    amountUnknown: 'valor ainda indefinido',
    durationsTitle: 'Prazos',
    duration: '{title}: {duration}',
    someone: 'alguém do caso',
    report: {
      open: 'Avisar regra errada',
      title: 'Avisar regra errada',
      legend: 'O que parece errado?',
      reason:
        '{reason, select, outdated {Está desatualizada} wrong_amount {O valor está errado} wrong_condition {A condição está errada} source_mismatch {A fonte não diz isso} other {Outro motivo}}',
      note: 'Quer contar mais? (opcional)',
      noteHint:
        'Até 500 caracteres. Só você vê esta nota. Quem revisa as regras vê apenas o motivo.',
      send: 'Enviar aviso',
      sending: 'Enviando…',
      cancel: 'Cancelar',
      sent: 'Aviso enviado. Quem revisa as regras vai conferir esta regra.',
      tooMany: 'Você já mandou muitos avisos hoje. Tente de novo amanhã.',
      failure: 'Não deu para enviar o aviso agora. Tente de novo.',
    },
    /** A member's request to update one route (ADR-0031, #462), which an admin releases or declines. */
    update: {
      open: 'Pedir atualização desta regra',
      title: 'Pedir atualização desta regra',
      lead: 'Achou que esta regra mudou ou está desatualizada? Conte para quem administra. Se quem administra liberar, o Arca pesquisa de novo nos sites oficiais. A regra só muda com base em fonte oficial e depois que um administrador aprovar.',
      note: 'O que você notou? (opcional)',
      links: 'Links de páginas oficiais, um por linha (opcional)',
      badLinks: 'Use até {max} links, cada um começando com https://.',
      file: 'Cópia de uma página oficial (opcional)',
      fileHint:
        'Só cópias de páginas oficiais, em PDF, HTML ou texto. Nunca mande documentos pessoais, como passaporte ou certidão.',
      badFile: 'Este arquivo não serve: use PDF, HTML ou texto, com até 16 MB.',
      privacy:
        'Só quem administra lê o que você mandar. Nada disso vai para a IA: se houver um link oficial, quem administra decide se usa.',
      send: 'Enviar pedido',
      sending: 'Enviando…',
      cancel: 'Cancelar',
      failure:
        '{reason, select, limited {Você já mandou muitos pedidos nas últimas 24 horas. Tente de novo mais tarde.} update_live {Já existe um pedido desta regra esperando ou uma atualização em andamento.} not_found {O Arca não encontrou esta regra ou o arquivo enviado.} not_uploaded {O arquivo ainda não terminou de subir. Tente de novo.} upload_mismatch {O arquivo chegou diferente do que foi escolhido. Escolha de novo e reenvie.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu para enviar o pedido agora. Tente de novo.}}',
      yours: 'Seu pedido de atualização:',
      state:
        '{state, select, received {Recebido} released {Liberado} finished {Concluído} other {Recusado}}',
      stateHint:
        '{state, select, received {Espera alguém que administra ler e decidir.} released {O Arca está pesquisando de novo nos sites oficiais.} finished {A pesquisa terminou. A proposta espera a revisão de quem administra.} other {Quem administra decidiu não seguir com este pedido. Você pode mandar outro.}}',
      stoppedHint:
        'A pesquisa parou antes de chegar a uma proposta. Quem administra vai decidir o que fazer, e você pode mandar outro pedido.',
      reason: 'Motivo: {reason}',
    },
  },
  /** The family plan (ADR-0040): each person's route, who goes along, and who goes first. */
  plan: {
    title: 'Plano da família',
    lead: 'Escolha a rota de cada pessoa, quem vai junto e quem vai primeiro. O Arca confere cada mudança com as regras em vigor em {date}, contando só quem vai nela.',
    open: 'Montar o plano da família',
    signIn: 'Entre para ver o plano da família.',
    noCase: 'Comece o caso na área da família para montar o plano.',
    loadFailure: 'Não conseguimos carregar o plano agora.',
    tooMany: 'Você abriu esta tela muitas vezes na última hora. Espere um pouco e tente de novo.',
    retry: 'Tentar de novo',
    back: 'Voltar para as rotas',
    add: 'Adicionar mudança',
    shared: 'Todo mundo que participa do caso vê e edita este plano.',
    emptyTitle: 'O plano ainda está vazio',
    emptyBody: 'Comece por quem vai primeiro: escolha a rota dessa pessoa e quem vai junto.',
    stage: 'Etapa {n}',
    stageFirst: 'Quem vai primeiro',
    stageLater: 'Depois da etapa {previous}',
    principal: '{name} pede o visto',
    takes: 'leva {names}',
    takesNobody: 'sem acompanhantes',
    alreadyThere: '{name} já vai na etapa {stage}.',
    noVersion: 'Rota sem versão ativa',
    notCovered:
      'Esta rota não leva {names}. Tire quem ficou de fora desta mudança ou escolha outra rota.',
    maybeCovered:
      'Ainda não dá para saber se esta rota leva {names}. As perguntas na tela de rotas resolvem isso.',
    coverage:
      '{coverage, select, covered {A rota leva junto.} possible {Ainda não dá para saber se a rota leva junto.} unknown {A rota não tem versão em vigor, então ainda não dá para saber.} other {A rota não leva junto.}}',
    details: 'Ver detalhes',
    documents: 'Lista de documentos da rota',
    edit: 'Editar',
    remove: 'Tirar do plano',
    closeDetail: 'Fechar detalhes',
    sideTitle: 'Detalhes da mudança',
    summaryTitle: 'Resumo do plano',
    totalTitle: 'Total em dinheiro do plano',
    noTotal: 'Nenhum custo anotado ainda',
    totalHow:
      'Soma dos totais de cada mudança, contando só quem vai em cada uma. Não inclui câmbio, advogado nem viagem.',
    peopleTitle: 'Quem já está no plano',
    allPlanned: 'Todo mundo do caso já tem uma etapa.',
    unplanned: 'Ainda sem etapa: {names}.',
    saveFailure:
      '{reason, select, changed {Alguém alterou o plano enquanto você editava. Já carregamos o plano atualizado: confira e salve de novo.} invalid {O plano cita alguém que não está mais no caso ou repete uma rota para a mesma pessoa. Recarregue a tela e tente de novo.} limited {Você salvou muitas vezes na última hora. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu para salvar o plano agora. Tente de novo.}}',
    guideTitle: 'Como montar o plano',
    guideMoves:
      'Cada mudança é um pedido de visto: uma pessoa pede e leva junto quem a rota aceita. O Arca avalia a rota só com quem vai naquela mudança, então a renda exigida e as taxas mudam conforme o grupo.',
    guideStages:
      'As etapas dizem a ordem. Quem vai primeiro fica na etapa 1, e quem vai depois entra numa etapa seguinte.',
    reunionTitle: 'Reagrupamento familiar',
    reunion:
      'Para levar alguém depois, crie numa etapa seguinte uma mudança em que quem já mora lá pede o visto e leva quem vai. O tempo de residência sai dos períodos de residência anotados no caso. Se o país tiver uma rota de reagrupamento familiar, ela aparece na lista de rotas.',
    editor: {
      title: '{editing, select, yes {Editar mudança} other {Nova mudança}}',
      principalHint: 'A pessoa que pede o visto; é por ela que a rota é avaliada.',
      route: 'Rota',
      pick: 'Escolha',
      statusNow: 'Situação hoje, com a família toda:',
      taken: 'Essa pessoa já tem esta rota no plano.',
      stage: 'Etapa',
      stageHint: 'A etapa 1 é de quem vai primeiro.',
      together: 'Quem vai junto',
      togetherHint:
        'Marque só quem vai nesta mudança. Quem for depois pode entrar numa etapa seguinte.',
      save: 'Salvar no plano',
      saving: 'Salvando…',
      cancel: 'Cancelar',
    },
  },
  /** A route's document checklist (spec #519): what each person hands in, with its sources. */
  checklist: {
    title: 'Lista de documentos',
    open: 'Ver a lista de documentos',
    lead: '{name} como requerente principal. Antes de juntar cada documento, confira a fonte oficial: ela vale mais que este resumo.',
    signIn: 'Entre para ver os documentos.',
    noCase: 'Comece o caso na área da família para ver os documentos.',
    missing: 'Esta lista não existe mais. Escolha a rota de novo.',
    noRouteTitle: 'Escolha uma rota',
    noRoute: 'Cada rota pede documentos diferentes: busque a que a família quer seguir.',
    toRoutes: 'Ver as rotas da família',
    picker: {
      planTitle: 'No plano da família',
      planLead: 'Abra a lista de uma rota do plano, ou busque outra.',
      open: 'Buscar uma rota',
      openOther: 'Buscar outra rota',
      title: 'Escolher uma rota',
      search: 'Buscar por país ou rota',
      none: 'Nenhuma rota com esse nome.',
      noRoutes: 'Ainda não há rota com lista de documentos para mostrar.',
      loadFailure: 'Não conseguimos carregar as rotas agora.',
    },
    loadFailure: 'Não conseguimos montar a lista de documentos agora.',
    tooMany: 'Você abriu esta tela muitas vezes na última hora. Espere um pouco e tente de novo.',
    retry: 'Tentar de novo',
    back: 'Voltar para Documentos',
    unavailable: 'Esta rota não tem uma regra em vigor no Arca.',
    pending:
      'A regra desta rota está aguardando ativação. A lista de documentos aparece quando ela for ativada.',
    newerVersion:
      'Uma versão nova desta regra vale a partir de {date} e ainda aguarda ativação. A lista pode mudar.',
    notCovered:
      'O Arca ainda não sabe quais documentos esta rota pede. A lista aparece depois que a regra for pesquisada nos sites oficiais.',
    noneAsked: 'Esta rota não pede nenhum documento.',
    noneApply: 'Nenhum documento desta rota vale para esta família agora.',
    peopleTabs: 'De quem é a lista',
    role: '{role, select, principal {Requerente principal} dependent {Dependente} possible_dependent {Possível dependente} other {Família toda}}',
    possibleNote:
      'Ainda não dá para saber se esta pessoa entra na rota. Se entrar, estes são os documentos dela.',
    unitTitle: 'Família toda',
    unitLead: 'Entregues uma vez só, valendo para todos.',
    count: '{n, plural, =0 {Nenhum documento} one {# documento} other {# documentos}}',
    nothingHere: 'Nada a entregar aqui.',
    mayApply: 'Pode ser pedido',
    dependsOn: 'Para saber, falta responder:',
    dependsOnSource:
      'Depende de uma informação que o Arca ainda não pergunta. Confira na fonte oficial.',
    answer: 'Responder',
    askKeeper: 'Peça para quem cuida dos dados de {name}: {question}',
    apostille: 'Apostila: {value, select, yes {precisa} no {não precisa} other {o Arca não sabe}}',
    translation:
      'Tradução: {value, select, sworn {juramentada} certified {certificada} none {não precisa} unknown {o Arca não sabe} other {confira na fonte}}',
    validity: 'Validade: {duration} a partir da emissão',
    validityUnknown: 'Validade: o Arca não sabe',
    guideTitle: 'Onde tirar ({country})',
    guideUnknown: 'O Arca ainda não sabe onde tirar este documento.',
    cost: 'Custo: {amount}',
    leadTime: 'Prazo: de {min} a {max}{business, select, yes {, em dias úteis} other {}}',
    leadTimeExact: 'Prazo: {duration}{business, select, yes {, em dias úteis} other {}}',
    online: 'Pedir pela internet',
    routeProgress: 'Documentos que a família já tem',
    listProgress: 'Já tem',
    progressValue: '{had} de {total}',
    mark: {
      group: 'Você já tem “{title}”?',
      had: 'Já tenho',
      missing: 'Falta',
      state: '{state, select, had {Já tem} other {Falta}}',
      linked: 'No cofre: {name}',
      linkedUnnamed: 'Ligado a um documento do cofre. Abra o cofre para ver qual.',
      linkedElsewhere: 'Ligado a um documento que não está no seu cofre.',
      linkedHere: 'Tem um documento do cofre ligado',
      unlink: 'Desligar',
      openVault: 'Abra o cofre para ligar um documento a este item',
      vaultEmpty: 'Seu cofre ainda não tem documentos.',
      toVault: 'Guardar um documento',
      linkLabel: 'Ligar um documento do cofre',
      linkHint: 'Ele passa a aparecer também em {country}, no cofre.',
      linkPlaceholder: 'Escolha um documento',
      link: 'Ligar',
      hidden: 'Só quem cuida dos dados de {name} vê o que já foi juntado.',
      failure:
        '{reason, select, not_found {Não deu para salvar. A pessoa, a regra ou o documento mudou. Atualize a página.} case_limit {Esta pessoa já tem marcações demais nesta rota. Tire as que não precisa mais.} cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} limited {Muitas mudanças em pouco tempo. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu para salvar desta vez. Tente de novo.}}',
    },
    noLongerAsked: {
      title: 'Não são mais pedidos',
      lead: 'A regra mudou e não pede mais estes documentos. As marcações ficaram guardadas aqui. Tire as que não precisar.',
      untitled: 'Documento que a regra não pede mais',
      clear: 'Tirar marcação',
    },
  },
  /** Leaving a country (ADR-0038): what to do, and the documents that trace the money. */
  departure,
  reports,
  /** Recognising a regulated profession abroad, step by step (ADR-0041). */
  recognition,
  /** Where to get each document kind, per issuing country (ADR-0039). */
  documentGuide,
  /** Comparar destinos (ADR-0026): one adult's own ranking of the countries that have a route. */
  compare: {
    title: 'Comparar destinos',
    lead: 'Dê peso ao que importa para você e veja os países em ordem. Só você vê suas escolhas.',
    signIn: 'Entre para comparar destinos.',
    noCase: 'Comece o caso na área da família para comparar destinos.',
    openFamily: 'Ir para a área da família',
    loadFailure: 'Não conseguimos abrir a comparação agora.',
    tooMany: 'Você abriu esta tela muitas vezes na última hora. Espere um pouco e tente de novo.',
    retry: 'Tentar de novo',
    noVersion:
      'Os critérios dos países ainda aguardam ativação. Até lá, só contam os critérios que você criar.',
    noActiveData:
      'No momento, não há dados ativos dos países. Por enquanto, só contam os critérios que você criar.',
    pendingNewer:
      'Há dados mais novos dos países aguardando ativação. Até lá, a comparação usa os dados atuais.',
    jumpToWeights: 'Ajustar os pesos',
    searchLabel: 'Buscar país',
    scoreFilter: 'Mostrar',
    scoreFilterChoice: '{score, select, scored {Com nota} unscored {Sem nota} other {Todos}}',
    noMatch: 'Nenhum país bate com a busca ou o filtro.',
    noRankedMatch:
      'Nenhum país do ranking bate com a busca ou o filtro. Veja os de poucos dados abaixo.',
    tableCaption:
      'Países em ordem de nota, com a nota de cada critério e o peso que você deu a ele.',
    countryColumn: 'País',
    routesColumn: 'Rotas e fontes',
    tableRegion: 'Tabela de comparação',
    scrollBack: 'Critérios anteriores',
    scrollForward: 'Mais critérios',
    rowDetails: 'Detalhes de {country}',
    totalColumn: 'Nota final',
    fromData: 'Dado público',
    fromStars: 'Suas estrelas',
    weight: 'Peso',
    sources: 'Ver as fontes',
    saving: 'Salvando…',
    saveFailure:
      '{reason, select, limited {Foram muitas mudanças em pouco tempo. Espere um pouco e tente de novo.} changed {Seus critérios mudaram em outra tela. Abrimos a versão mais recente.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu para salvar a última mudança. Tente de novo.}}',
    rankingTitle: 'Seu ranking',
    empty: 'Ainda não há países com rota na base de conhecimento.',
    allHidden: 'Você ocultou todos os países. Mostre algum de novo para ver o ranking.',
    noneRanked:
      'Nenhum país tem nota em pelo menos metade do seu peso ainda. Eles estão em “Poucos dados”, logo abaixo.',
    place: '{rank}º lugar',
    outOf: 'de 10',
    totalLabel: 'nota final {total} de 10',
    noTotal: 'Sem nota',
    coverage: 'Dados conhecidos: {coverage}%',
    routes: 'Ver as rotas',
    hide: 'Ocultar',
    hideLabel: 'Ocultar {country}',
    details: '{criteria, plural, =0 {Mais opções} other {Notas por critério}}',
    detailsLabel: '{criteria, plural, =0 {Mais opções} other {Notas por critério}}: {country}',
    suggestionsAndOwn: 'Sugestões e critérios próprios',
    oldSource: 'Fonte desatualizada',
    zeroLeftOut: 'Critérios com peso 0 não aparecem aqui.',
    noData: 'sem dado',
    notRated: 'sem nota',
    weightOf: 'peso {weight}',
    source: 'Fonte: {url} · conferida em {date}',
    stale: 'Esta fonte foi conferida há mais de {days} dias e precisa ser checada de novo.',
    rating: 'Sua nota',
    ratingFor: 'Sua nota para {criterion} em {country}',
    star: '{n, plural, one {# estrela} other {# estrelas}} de 5',
    clearStars: 'Tirar a nota',
    clearStarsFor: 'Tirar a nota de {criterion} em {country}',
    fewDataTitle: 'Poucos dados',
    fewDataCount: 'Poucos dados ({count})',
    moreCountries: '{count, plural, one {Mais # país} other {Mais # países}}',
    fewDataLead:
      'Menos da metade do seu peso tem nota nestes países. Dê estrelas a eles nos critérios sem sugestão do Arca para que entrem no ranking.',
    hiddenTitle: 'Países ocultos',
    hiddenLead: 'Eles continuam com nota, mas ficam fora do ranking.',
    show: 'Mostrar de novo',
    showLabel: 'Mostrar de novo: {country}',
    weightsTitle: 'Seus pesos',
    weightsLead: '0 deixa o critério de fora. 5 é o que mais importa.',
    measuredTitle: 'Medidos com dados',
    measuredLead: 'A nota vem de dados públicos de cada país.',
    personalTitle: 'Critérios pessoais e próprios',
    personalLead:
      'Onde há dado público, o Arca já sugere uma nota de 1 a 5 estrelas, com a fonte. Confirme ou mude nas notas ou nos detalhes de cada país.',
    rename: 'Renomear',
    renameLabel: 'Renomear {name}',
    newName: 'Novo nome',
    save: 'Salvar',
    cancel: 'Cancelar',
    remove: 'Apagar',
    removeLabel: 'Apagar {name}',
    removeConfirm: 'Apagar “{name}” e as estrelas que você deu nele?',
    addTitle: 'Criar um critério próprio',
    addLabel: 'Nome do critério',
    addHint: 'Por exemplo: voo direto para o Brasil.',
    ownTitle: 'Seus critérios',
    ownLead: 'Crie o que pesa para você e dê estrelas a cada país na tabela.',
    suggestionsTitle: 'Sugestões',
    suggestionsLead:
      'Critérios que costumam pesar na escolha de um país. Ajuste o peso e toque em + para usar, ou em − para tirar da lista.',
    suggestionWeight: 'Peso inicial de {name}',
    addSuggestion: 'Usar {name}',
    dismissSuggestion: 'Tirar {name} das sugestões',
    suggestionDone:
      '{kind, select, added {“{name}” entrou nos seus critérios.} other {“{name}” saiu das sugestões.}}',
    undo: 'Desfazer',
    noSuggestions: 'Não há mais sugestões no momento.',
    suggest: 'Pedir sugestões ao Arca',
    suggestMore: 'Pedir outras ao Arca',
    suggesting: 'O Arca está pensando em critérios…',
    suggestNote: 'Sugestões marcadas com “Arca” vêm de uma IA. Confira antes de usar.',
    fromArca: 'Arca',
    suggestFailure:
      '{reason, select, suggestions_unavailable {As sugestões do Arca não estão disponíveis agora. A lista pronta continua aqui.} suggestions_timeout {O Arca demorou demais. Tente de novo.} suggestions_unparsable {O Arca não conseguiu montar sugestões desta vez. Tente de novo.} limited {Você pediu muitas sugestões. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
    suggestion: {
      'citizenship-time': 'Tempo até a cidadania',
      'dual-citizenship': 'Aceita dupla cidadania com o Brasil',
      'housing-cost': 'Custo da moradia',
      'diploma-recognition': 'Validar diploma brasileiro',
      'welcome-to-immigrants': 'Acolhida a imigrantes',
      stability: 'Estabilidade política e econômica',
      'direct-flight': 'Voo direto para o Brasil',
      'time-zone': 'Fuso horário próximo ao de Brasília',
      'public-transport': 'Transporte público',
      'public-university': 'Universidade pública acessível',
      banking: 'Abrir conta e ter crédito',
      outdoors: 'Natureza e vida ao ar livre',
    },
    add: 'Criar',
    ownLimit: 'Você já tem {max} critérios próprios. Apague um para criar outro.',
    /** Labels by criterion ID; a criterion without one shows the title in the data. */
    criterion: {
      'cost-of-living': 'Custo de vida',
      safety: 'Segurança',
      healthcare: 'Saúde',
      climate: 'Clima',
      language: 'Idioma',
      schools: 'Escolas',
      jobs: 'Emprego na sua área',
      taxes: 'Impostos',
      'distance-to-brazil': 'Distância do Brasil',
      'brazilian-community': 'Comunidade brasileira',
    },
    /** The value behind an objective score, by indicator ID; without one, the value and the data's unit. */
    reading: {
      'price-level': 'Preços em {value}, com os EUA em 100',
      homicides: '{value} homicídios por 100 mil habitantes',
      'health-coverage': 'Cobertura de saúde em {value} de 100',
    },
    /** Stars Arca suggests from public data (ADR-0035), by suggestion key. */
    suggested: {
      stars: 'Sugestão do Arca: {n, plural, one {# estrela} other {# estrelas}}',
      scored: '{score} (sugerida)',
      confirm: 'Usar esta nota',
      confirmFor: 'Usar esta nota para {criterion} em {country}',
      reason: {
        climate: 'temperatura média anual do país: {value} °C',
        language:
          '{value, select, pt {lá se fala português} es {lá se fala espanhol, parecido com o português} it {lá se fala italiano, parecido com o português} en {lá se fala inglês} other {o idioma de lá é bem diferente do português}}',
        schools: 'média de {value} pontos no PISA, a prova internacional de alunos de 15 anos',
        jobs: 'desemprego de {value}%',
        taxes: 'maior alíquota do imposto de renda: {value}%',
        'distance-to-brazil': 'cerca de {value} km em linha reta de São Paulo até a capital',
        'brazilian-community': '{value} pessoas nascidas no Brasil moram lá',
        'housing-cost': 'preço de moradia e contas da casa: {value}, com a média do mundo em 100',
        'welcome-to-immigrants':
          'nota {value} de 100 no índice de integração de imigrantes (MIPEX)',
        stability: 'nota {value} de 100 em estabilidade política no Banco Mundial',
        'direct-flight':
          '{value, select, direct {tem voo direto saindo do Brasil} other {só com conexão saindo do Brasil}}',
        'time-zone':
          '{n, plural, =0 {mesmo horário de Brasília} one {# hora de diferença de Brasília} other {# horas de diferença de Brasília}}',
        'public-transport': '{value}% da população das cidades mora perto de transporte público',
        banking: '{value}% dos adultos têm conta em banco',
        outdoors: '{value}% do território é área protegida',
      },
    },
    /** Regions inside a country (ADR-0042): ranked with the same weights; visas stay national. */
    regions: {
      show: '{n, plural, one {Ver a região} other {Ver as # regiões}}',
      hide: 'Esconder as regiões',
      count: '{n, plural, one {# região} other {# regiões}}',
      showLabel:
        '{n, plural, one {Ver a região de {country}} other {Ver as # regiões de {country}}}',
      hideLabel: 'Esconder as regiões de {country}',
      title: 'Regiões de {country}',
      lead: 'O visto vale para o país todo. Aqui você vê onde morar dentro dele, com os mesmos pesos. Notas em cinza são as do país, onde ainda não há dado da região.',
      likeCountry: 'como no país',
      likeCountryScore: '{score} · como no país',
      place: '{rank}º lugar em {country}',
      sourcesLabel: 'Ver as fontes de {region}',
    },
    /** A region's suggestion reason where the country's wording would mislead, by suggestion key. */
    regionReason: {
      climate: 'temperatura média anual da região: {value} °C',
      taxes: 'maior alíquota do imposto de renda na região: {value}%',
      'housing-cost': 'preço da moradia: {value}% da média do país',
      /** A token's whole phrase, since an ICU select cannot name a hyphenated token. */
      language: {
        'es-ca': 'além do espanhol, fala-se catalão (ou valenciano)',
        'es-gl': 'além do espanhol, fala-se galego, bem próximo do português',
        'es-eu': 'além do espanhol, fala-se basco, bem diferente do português',
      },
      'brazilian-community': '{value} pessoas nascidas no Brasil moram na região',
      'direct-flight':
        '{value, select, direct {tem voo direto saindo do Brasil para um aeroporto da região} other {só com conexão saindo do Brasil}}',
    },
    valueUnit: '{value} · {unit}',
    inYear: '{reading} ({year})',
  },
  /** The activation screen (spec 0007, R7), shown to admins only. */
  knowledge: {
    title: 'Regras',
    /** A route with no title in Portuguese yet says which language it is showing. */
    englishTitle: '{title} (título em inglês)',
    /** Before the English title as the version stores it, under the translated heading. */
    storedTitle: 'Título como está na regra:',
    /** An owner-list admin's correction requests on a version (ADR-0029). */
    corrections: {
      open: 'Apontar erro',
      formTitle: 'Apontar erro na regra',
      privacy: 'Não coloque dados pessoais: nada de nomes, documentos ou números da família.',
      note: 'O que está errado?',
      link: 'Link',
      linkHint: 'Endereço completo, começando com https://',
      text: 'Texto colado',
      addLink: 'Adicionar link',
      addText: 'Colar um texto',
      addFile: 'Anexar arquivo',
      fileHint:
        'Arquivo: só PDF, HTML ou texto de até 16 MB, salvo de um site oficial. Nunca um documento pessoal.',
      fileRefused: 'Este arquivo não é aceito: só PDF, HTML ou texto de até 16 MB.',
      fileState:
        '{state, select, sending {Enviando…} ready {Anexado} other {O arquivo não subiu. Remova e anexe de novo.}}',
      removeFile: 'Remover',
      copyOf: 'Este arquivo é cópia de qual página da regra?',
      copyOfHint: 'Saia da sua conta antes de salvar a página.',
      notACopy: 'Nenhuma, é só uma pista',
      copyOfPage: 'Cópia da página',
      fileMismatch: 'Um arquivo chegou diferente do que você escolheu. Remova e anexe de novo.',
      fileMissing: 'Um arquivo ainda não terminou de subir. Remova e anexe de novo.',
      send: 'Enviar pedido',
      sending: 'Enviando…',
      cancel: 'Cancelar',
      sent: 'Pedido enviado.',
      tooMany: 'Você já mandou muitos pedidos nas últimas 24 horas. Tente de novo mais tarde.',
      sendFailure: 'Não deu para enviar o pedido agora. Confira os links e tente de novo.',
      alreadyCorrected:
        'Esta versão já tem uma correção ativa. Aponte o erro na versão que corrige esta.',
      title: 'Pedidos de correção',
      loadFailure: 'Não deu para carregar os pedidos de correção agora.',
      state:
        '{state, select, open {Aberto} taken {Em correção} answered {Respondido} other {Fechado}}',
      item: '{kind, select, version {Versão inteira} settings {Configurações da versão} requirement {Requisito: {title}} assessment {Critério subjetivo: {title}} dependent {Dependente: {title}} cost {Custo: {title}} duration {Prazo: {title}} other {Grupo de países: {title}}}',
      filedAt: 'Enviado em {date}',
      sourceKind: '{kind, select, link {Link} file {Arquivo} other {Texto colado}}',
      fileSummary: '{type, select, pdf {PDF} html {HTML} other {Texto}} de {size}',
      fileName: 'pedido-de-correcao-arquivo-{n}',
      download: 'Baixar arquivo',
      downloadFailure: 'Não deu para baixar o arquivo agora. Tente de novo.',
      erased:
        'O prazo de guarda acabou: o texto, os links e os arquivos deste pedido foram apagados.',
      close: 'Fechar pedido',
      closeFailure: 'Não deu para fechar o pedido agora. Tente de novo.',
      answerVersion: 'A sessão de correção propôs a versão {number}.',
      openVersion: 'Abrir a versão {number}',
      answerNoChange: 'A sessão de correção não mudou a regra:',
      copiedFrom: 'Copiado de',
    },
    /** "Pedido de regra nova" (ADR-0029, new routes), for owner-list admins. */
    routeRequests: {
      title: 'Regras novas',
      lead: 'Falta uma regra porque o site oficial não deixa o Arca ler? Guarde aqui as páginas salvas em PDF para consultar depois. Para o Arca pesquisar e montar a regra, use “Pedir rota nova ao Arca”.',
      open: 'Pedir regra nova',
      formTitle: 'Pedido de regra nova',
      stepCount: 'Passo {n} de {total}',
      stepTitle:
        '{step, select, route {O que falta} pages {Páginas oficiais} passages {Trechos que importam} other {Revisar e enviar}}',
      routeLead:
        'Escolha o país e diga o nome do visto como está no site oficial e o perfil geral de quem pode pedir. Sem dados da família. Exemplo: Visto D7 de Portugal, para quem vive de renda ou aposentadoria.',
      country: 'País',
      pickCountry: 'Escolha o país',
      note: 'Qual visto, residência ou cidadania falta, e para que perfil?',
      pagesLead:
        'Abra cada página oficial que fala dessa regra sem entrar em nenhuma conta. Salve como PDF (Imprimir › Salvar como PDF) e anexe aqui com o endereço da página.',
      knownHosts: 'Sites oficiais que o Arca já conhece para {country}: {hosts}.',
      noKnownHosts:
        'O Arca ainda não tem a lista de sites oficiais de {country}. Use só páginas de órgãos do governo.',
      pageAddress: 'Endereço da página',
      attachCopy: 'Anexar o PDF da página',
      removePage: 'Remover página',
      addPage: '{first, select, true {Adicionar uma página} other {Adicionar outra página}}',
      copyHint:
        'PDF, HTML ou texto de até 16 MB, salvo do site oficial. Nunca um documento pessoal.',
      passagesLead:
        'Cole os trechos de cada assunto abaixo, para achar depois o ponto certo no PDF. Pule o que não se aplica.',
      topic:
        '{topic, select, requirements {Requisitos} amounts {Valores} deadlines {Prazos} other {Dependentes}}',
      topicHint:
        '{topic, select, requirements {Quem pode pedir e o que precisa comprovar.} amounts {Taxas, renda mínima, investimento, seguro.} deadlines {Validade, tempo de análise, renovação.} other {Quem pode ir junto: cônjuge, filhos, pais.}}',
      passage: 'Trecho colado',
      passagePage: 'De qual página?',
      noPage: 'Não sei ou é de outra página',
      addPassage: 'Colar um trecho',
      removePassage: 'Remover trecho',
      reviewCountry: 'Regra nova para {country}:',
      reviewCounts:
        '{pages, plural, one {# página} other {# páginas}} ({copies, plural, =0 {nenhuma em PDF} other {# em PDF}}) e {passages, plural, =0 {nenhum trecho} one {# trecho} other {# trechos}}.',
      reviewNext:
        'O pedido fica guardado aqui. Nada muda para a família até você ativar uma regra.',
      next: 'Continuar',
      back: 'Voltar',
      sent: 'Pedido guardado.',
      sendFailure: 'Não deu para enviar o pedido agora. Confira os endereços e tente de novo.',
      loadFailure: 'Não deu para carregar os pedidos de regra nova agora.',
      answerRoute: 'A sessão de correção escreveu a regra. Falta você ativar.',
      openRoute: 'Abrir a versão proposta',
      answerNoRoute: 'A sessão de correção não escreveu a regra:',
    },
    reports: {
      title: 'Avisos de regra errada',
      lead: 'Pessoas do caso marcaram estes requisitos como possivelmente errados. Pesquise a regra nas fontes antes de encerrar os avisos.',
      none: 'Nenhum aviso aberto.',
      loadFailure: 'Não conseguimos carregar os avisos agora.',
      item: '{title} (versão {number}), requisito {requirement}',
      reason:
        '{reason, select, outdated {desatualizada} wrong_amount {valor errado} wrong_condition {condição errada} source_mismatch {a fonte não diz isso} other {outro motivo}}: {n, plural, one {# aviso} other {# avisos}}',
      close: 'Já pesquisei, encerrar os avisos',
      closeFailure: 'Não deu para encerrar os avisos agora. Tente de novo.',
    },
    lead: 'Aqui você confere cada versão de rota e dos dados que comparam os destinos antes de o app usar. Nada vale antes de você ativar.',
    signIn: 'Entre na sua conta para ver as versões.',
    notAdmin: 'Só um administrador pode abrir esta tela.',
    loadFailure: 'Não deu para carregar as versões agora.',
    retry: 'Tentar de novo',
    settings: {
      intro: 'Você aprova as versões de rota que o Arca usa nas avaliações.',
      open: 'Abrir as regras',
    },
    /** The versions split into lists, each grouped by country. */
    lists: {
      label: 'Listas de versões',
      proposed: 'Propostas',
      active: 'Ativas',
      previous: 'Anteriores',
      sections: 'Partes das regras',
      rules: 'Regras',
      lead: {
        proposed: 'Esperam sua decisão. Abra uma para ativar ou recusar.',
        active: 'O que o Arca usa hoje e o que já tem data para começar.',
        previous: 'Trocadas por uma versão mais nova ou recusadas. Ficam aqui como histórico.',
        requests: 'Avisos de regra errada, pedidos dos participantes e pedidos de regra nova.',
      },
      empty: {
        proposed: 'Nenhuma versão esperando decisão.',
        active: 'Nenhuma versão ativa.',
        previous: 'Nenhuma versão anterior.',
      },
      from: 'A partir de {date}',
      previousState:
        '{state, select, rejected {Recusada} proposed {Substituída, sem decisão} other {Substituída}}',
      countries: 'Países',
      tally:
        '{proposed, plural, one {# proposta} other {# propostas}}, {active, plural, one {# ativa} other {# ativas}}, {previous, plural, one {# anterior} other {# anteriores}}, {waiting, plural, =0 {nenhum pedido esperando} one {# pedido esperando} other {# pedidos esperando}}',
      requestsTitle: 'Pedidos e avisos',
      requestCount: '{n, plural, =0 {Nada por enquanto} one {# item} other {# itens}}',
      /** What a folded card says about the versions under it. */
      summary: {
        one: '{versions}, com início em {date}',
        range: '{versions}, com início entre {from} e {to}',
        superseded: '{n, plural, one {# substituída} other {# substituídas}}',
        rejected: '{n, plural, one {# recusada} other {# recusadas}}',
        outcomes: '{span}. {outcomes}.',
      },
      folds: 'Expandir ou recolher os cartões',
      expandAll: 'Expandir tudo',
      collapseAll: 'Recolher tudo',
    },
    /** How the activation screen lays out its lists, remembered on this device. */
    layout: {
      label: 'Forma de ver',
      countries: 'Por país',
      grid: 'Grade de países',
      side: 'Pedidos ao lado',
    },
    review: {
      versions: '{n, plural, one {# versão} other {# versões}}',
      versionNumber: 'Versão {number}',
      comparisons: 'Comparar destinos',
    },
    versionTitle: '{title} · versão {number}',
    versionMeta: '{country} · em vigor a partir de {date}',
    state:
      '{state, select, active {Versão ativa} rejected {Versão recusada} other {Versão proposta}}',
    back: 'Voltar para a lista',
    underCent: 'menos de US$ 0,01',
    closed: 'Rota encerrada',
    corrects: 'Corrige a versão {number}.',
    currency: 'Valores em {currency}.',
    tags: 'Etiquetas',
    hash: 'Código do conteúdo (SHA-256)',
    section: {
      settings: 'Configurações da versão',
      requirements: 'Requisitos',
      assessments: 'Critérios subjetivos',
      dependents: 'Dependentes',
      costs: 'Custos',
      durations: 'Prazos',
      sources: 'Fontes',
      countrySets: 'Grupos de países',
      cases: 'Casos de teste da regra',
      changes: 'O que mudou',
    },
    /** The review of one version, a step per section (spec 0007, R7). */
    wizard: {
      steps: 'Passos da revisão',
      progress: 'Passo {current} de {total}',
      back: 'Voltar',
      next: 'Próximo: {step}',
      previous: 'Passo anterior',
      following: 'Próximo passo',
      decision: 'Decisão',
      count: '{n, plural, =0 {nenhum item} one {# item} other {# itens}}',
    },
    firstVersion: 'Primeira versão desta rota, então não há o que comparar.',
    changesSince: 'Comparada com a versão {number}:',
    noChanges: 'O conteúdo é igual ao da versão {number}.',
    change: '{section}: {details}',
    changeAdded: 'itens novos: {items}',
    changeRemoved: 'itens removidos: {items}',
    changeChanged: 'itens alterados: {items}',
    field: {
      schemaVersion: 'versão do formato',
      routeId: 'rota',
      title: 'nome',
      country: 'país',
      tags: 'etiquetas',
      effectiveFrom: 'início da vigência',
      status: 'situação',
      currency: 'moeda',
      leapDayBirthday: 'aniversário de quem nasceu em 29 de fevereiro',
      leapDayBirthdaySources: 'fontes do aniversário em 29 de fevereiro',
      referenceDates: 'datas de referência',
      closureSources: 'fontes do encerramento',
      countries: 'lista de países',
      formerCountries: 'lista de países extintos',
      officialDomains: 'listas de sites oficiais',
    },
    leapDay:
      '{rule, select, february {Quem nasceu em 29 de fevereiro faz aniversário em 28 de fevereiro nos anos comuns.} march {Quem nasceu em 29 de fevereiro faz aniversário em 1º de março nos anos comuns.} unsettled {Nenhum texto oficial define quando faz aniversário quem nasceu em 29 de fevereiro. Nos anos comuns, entre 28 de fevereiro e 1º de março, a idade dessa pessoa fica em aberto.} other {A versão não diz quando faz aniversário quem nasceu em 29 de fevereiro.}}',
    referenceDates: 'Datas de referência: {dates}',
    closureSources: 'Fontes do encerramento: {sources}',
    pins: 'Arquivos fixados: {pins}',
    pin: '{id} (versão {number})',
    host: 'Site: {host}',
    noHost:
      'Este endereço não aponta para um site simples: tem usuário, porta ou caracteres estranhos. Desconfie antes de abrir.',
    facts: 'Dados lidos: {facts}',
    sourceIds: 'Fontes: {sources}',
    path: 'Caminho a partir do requerente principal: {path}',
    condition: 'Vale quando:',
    at: 'Na data {at}',
    appliesTo:
      '{appliesTo, select, principal {Para o requerente principal} each_dependent {Para cada dependente} other {Para a unidade}}',
    costKind: 'Tipo: {kind}',
    costKinds: {
      fee: 'taxa',
      capital: 'investimento',
    },
    amount: 'Valor:',
    onlyWhen: 'Só quando:',
    durationRange: '{title}: de {min} a {max}',
    duration: {
      year: '{n, plural, one {# ano} other {# anos}}',
      month: '{n, plural, one {# mês} other {# meses}}',
      day: '{n, plural, one {# dia} other {# dias}}',
    },
    countrySet: '{title} (versão {number}): {members}',
    sourceKind: '{kind, select, official {Fonte oficial} other {Fonte secundária}}',
    verifiedAt: 'Conferida em {date}',
    newHost: 'Site novo nesta rota',
    readAddress: 'O Arca lê o texto neste endereço',
    newAddressHost: 'Este endereço fica em um site novo nesta rota',
    case: '{id}: {status}',
    caseStatus:
      '{status, select, unavailable {Indisponível} not_eligible {Não elegível} missing_information {Faltam informações} needs_assessment {Depende de critério subjetivo} other {Elegível}}',
    caseDetails:
      'Regras de {date} · {dependents, plural, =0 {nenhum dependente} one {# dependente} other {# dependentes}} · {possible, plural, =0 {nenhum possível dependente} one {# possível dependente} other {# possíveis dependentes}}',
    caseMissing: 'Faltam: {facts}',
    summary: {
      button: 'Resumir regra',
      pending: 'Lendo a regra…',
      title: 'Resumo feito pelo Arca',
      watchPoints: 'Pontos de atenção',
      noWatchPoints: 'O Arca não apontou pontos de atenção.',
      note: 'O Arca usa IA e pode errar. Use o resumo para ler mais rápido e confira a regra e as fontes antes de ativar ou recusar.',
      failure:
        '{reason, select, summary_unavailable {O resumo não está disponível agora. A regra continua aqui para você ler.} summary_timeout {O Arca demorou demais. Tente de novo.} summary_unparsable {O Arca não conseguiu montar um resumo desta vez. Tente de novo.} limited {Você pediu muitos resumos. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
      retry: 'Tentar de novo',
    },
    /** An admin's update request for one route, followed stage by stage (ADR-0031). */
    update: {
      button: 'Pedir atualização',
      running: 'Atualização em andamento',
      confirmTitle: 'Pedir ao Arca para atualizar esta rota?',
      confirmLead:
        'O Arca pesquisa de novo nos sites oficiais, confere cada item com a fonte, corrige uma vez o que não bater e confere de novo. No fim sai uma proposta com três listas. A regra só muda se você aprovar.',
      cost: 'Costuma gastar alguns dólares do seu crédito da API. O custo exato aparece aqui no fim.',
      confirm: 'Pedir agora',
      starting: 'Começando a atualização…',
      startFailure:
        '{reason, select, limited {Muitos pedidos seguidos. Espere um pouco e tente de novo.} update_live {Já tem uma atualização desta rota em andamento.} update_off {Faltam as chaves da IA. Cadastre em Configurações › IA e tente de novo.} update_not_started {A atualização não conseguiu começar. A rota fica livre de novo em até 1 hora.} not_found {O Arca não encontrou esta rota.} list_pending {Esta rota depende de uma lista de sites oficiais que ainda não foi ativada. Ative ou recuse a lista na revisão da proposta antes de pedir outra atualização.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu para pedir a atualização. Tente de novo.}}',
      title: 'Atualização da rota',
      requestedAt: 'Pedida em {date}, a partir da versão {number}',
      chip: '{state, select, running {Em andamento} finished {Pronta} failed {Parou} other {Parou no meio}}',
      state:
        '{state, select, running {Em andamento. Pode sair desta tela: o Arca continua sozinho.} finished {Pronta. A proposta espera a sua revisão.} failed {Parou sem proposta.} other {Parou no meio e não terminou em 1 hora. Você pode pedir de novo.}}',
      failure:
        '{failure, select, research_timeout {A pesquisa demorou demais.} correction_timeout {A correção demorou demais.} research_unparsable {A resposta da pesquisa veio num formato que o Arca não entende.} correction_unparsable {A resposta da correção veio num formato que o Arca não entende.} research_failed {A pesquisa falhou.} correction_failed {A correção falhou.} validation_failed {A validação falhou.} final_validation_failed {A validação final falhou.} proposal_invalid {Mesmo depois da correção, a proposta não passou nas checagens do Arca.} unknown_route {O Arca não encontrou a versão de onde a atualização partiu.} not_configured {Faltam as chaves da IA em Configurações › IA.} other {Algo saiu da ordem esperada.}}',
      stages: 'Etapas da atualização',
      stage:
        '{stage, select, research {Pesquisa} validation {Validação} correction {Correção} other {Validação final}}',
      stageState:
        '{state, select, done {Feita} failed {Falhou} running {Agora} skipped {Não precisou} not_run {Não rodou} other {Na fila}}',
      lists: 'O que a proposta traz',
      list: '{list, select, confirmed {Confirmados} divergent {Divergentes} other {Não confirmados}}',
      review: 'A proposta virou a versão {number}. Abra para revisar e decidir.',
      open: 'Revisar a versão {number}',
      spent:
        '{state, select, running {Gasto até agora: {cost}.} other {Esta atualização custou {cost}.}}',
      costUnknown:
        'Não deu para calcular o custo: o Arca não tem o preço de um dos modelos usados, ou o modelo não informou quantos tokens gastou.',
      costScripted: 'Foi uma atualização de teste, sem IA de verdade. Não custou nada.',
      loadFailure: 'Não conseguimos carregar o andamento da atualização.',
    },
    /** Members' update requests waiting for an admin (ADR-0031, #462). */
    memberRequests: {
      title: 'Pedidos dos participantes',
      lead: 'Quando alguém da família pede a atualização de uma regra, o pedido aparece aqui. Liberar começa a atualização da rota, como “Pedir atualização”. Nada do que a pessoa escreveu ou anexou vai para a IA: se houver um link oficial útil, use na sua própria revisão.',
      none: 'Nenhum pedido por enquanto.',
      requestTitle: '{title}, versão {number}',
      filedAt: 'Pedido em {date}',
      noNote: 'A pessoa não escreveu nada.',
      byReport: 'Pedido pelo relatório',
      reportReason:
        'Motivo escrito pelo Arca no relatório de um participante, a partir do relato da família. É só uma suspeita: confira nos sites oficiais.',
      ownerFiles: 'Há um arquivo anexado. Só quem está na lista de donos pode baixar.',
      run: '{run, select, running {A atualização está em andamento.} finished {A atualização terminou. Abra a regra para revisar a proposta.} failed {A atualização parou sem proposta. Você pode recusar o pedido explicando o motivo.} other {A atualização parou no meio. Você pode recusar o pedido explicando o motivo.}}',
      release: 'Liberar',
      releasing: 'Liberando e começando a atualização…',
      released: 'Pedido liberado. A atualização começou.',
      decline: 'Recusar',
      reason: 'Motivo (opcional)',
      reasonHint: 'A pessoa que pediu vai ler. Até 500 caracteres.',
      confirmDecline: 'Recusar pedido',
      openVersion: 'Abrir a regra',
      failure:
        '{reason, select, limited {Muitas ações seguidas. Espere um pouco e tente de novo.} decided {Este pedido já foi liberado ou recusado. Recarregue a lista.} update_live {Já tem uma atualização desta rota em andamento.} update_off {Faltam as chaves da IA. Cadastre em Configurações › IA e tente de novo.} update_not_started {A atualização não conseguiu começar. A rota fica livre de novo em até 1 hora.} list_pending {Esta rota depende de uma lista de sites oficiais que ainda não foi ativada.} not_found {O Arca não encontrou este pedido.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo agora. Tente de novo.}}',
      loadFailure: 'Não conseguimos carregar os pedidos dos participantes.',
    },
    /** An admin's request for a route the catalog lacks, researched by the same pipeline (ADR-0031). */
    newRoute: {
      title: 'Rota nova pesquisada pelo Arca',
      lead: 'Falta um visto ou tipo de entrada? Diga o país e o nome do visto. O Arca pesquisa nos sites oficiais, monta a primeira versão da rota com os casos de teste, confere cada item e manda para você revisar. Nada muda até você aprovar.',
      country: 'País',
      pickCountry: 'Escolha o país',
      visa: 'Visto ou tipo de entrada',
      visaHint: 'O nome que está no site oficial. Sem dados da família.',
      links: 'Páginas oficiais para começar',
      linksHint:
        '{needed, select, none {Uma página por linha, até {max}. Se o Arca ainda não conhece os sites oficiais do país, pelo menos uma é obrigatória.} true {Obrigatório: o Arca ainda não conhece os sites oficiais de {country}. Uma página por linha, até {max}. A pesquisa começa pelos sites dessas páginas.} other {Opcional. Uma página por linha, até {max}. O Arca só lê páginas nos sites oficiais que já conhece de {country}.}}',
      newCountry:
        'Como o Arca ainda não tem sites oficiais de {country}, ele também propõe a primeira lista deles. Você decide a lista antes da rota.',
      cost: 'Costuma gastar alguns dólares do seu crédito da API. O custo exato aparece aqui no fim.',
      open: 'Pedir rota nova ao Arca',
      submit: 'Pedir ao Arca',
      starting: 'Começando a pesquisa…',
      badLinks:
        'Confira as páginas: cada linha precisa ser um endereço completo que começa com https://, e são no máximo {max}.',
      startFailure:
        '{reason, select, limited {Muitos pedidos seguidos. Espere um pouco e tente de novo.} update_live {Já tem um pedido de rota nova para este país em andamento.} update_off {Faltam as chaves da IA. Cadastre em Configurações › IA e tente de novo.} update_not_started {A pesquisa não conseguiu começar. O país fica livre de novo em até 1 hora.} not_found {Este país não está na lista do Arca.} links_needed {Para este país, informe pelo menos uma página oficial.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu para fazer o pedido. Confira os campos e tente de novo.}}',
      started:
        'Pedido feito. Pode sair desta tela: o Arca continua sozinho, e o andamento aparece abaixo.',
      recent: 'Pedidos recentes',
      requestTitle: '{visa}, {country}',
      requestedAt: 'Pedido em {date}',
      firstList: 'Inclui a primeira lista de sites oficiais do país.',
      review: 'A proposta virou a versão 1 de {routeId}. Abra para revisar e decidir.',
      openProposal: 'Revisar a proposta',
      loadFailure: 'Não deu para carregar os pedidos de rota nova agora.',
    },
    activate: '{subject, select, list {Ativar esta lista} other {Ativar esta versão}}',
    reject: '{subject, select, list {Recusar esta lista} other {Recusar esta versão}}',
    activateLead:
      'Ao ativar, as avaliações passam a usar esta versão sempre que a rota a escolher, a partir de {date}.',
    rejectLead:
      '{subject, select, list {A recusa vale para sempre: esta lista nunca mais será usada, e a rota que depende dela não pode ser ativada.} other {A recusa vale para sempre: esta versão nunca mais será usada.}}',
    rejectFallback:
      '{current, select, proposed {Hoje a rota escolhe esta versão, que ainda aguarda ativação.} other {Hoje a rota usa esta versão.}} {fallback, select, none {Se recusar, a rota fica sem versão e as avaliações mostram Indisponível.} active {Se recusar, ela volta para a versão {number}, que está ativa.} other {Se recusar, ela passa para a versão {number}, e as avaliações mostram Versão aguardando ativação até você ativá-la.}}',
    confirm: 'Confirmar com a chave de acesso',
    cancel: 'Agora não',
    passkeyLead: 'Para valer, a decisão pede a sua chave de acesso.',
    waiting: 'Confirme no seu dispositivo para continuar.',
    decided:
      '{subject, select, list {{kind, select, activate {Lista ativada.} other {Lista recusada.}}} other {{kind, select, activate {Versão ativada.} other {Versão recusada.}}}}',
    rejectedNote:
      '{subject, select, list {Esta lista foi recusada e não volta a ser usada.} other {Esta versão foi recusada e não volta a ser usada.}}',
    failure:
      '{reason, select, cancelled {Não deu para confirmar com a chave de acesso. Nada mudou. Tente de novo quando quiser.} changed {A confirmação não valeu: a versão pode ter mudado depois que você abriu a tela, ou a confirmação expirou. Nada foi decidido. Atualize a página e confira de novo.} limited {Muitas tentativas. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} rejected {Já foi recusada, e a recusa não pode ser desfeita.} list_pending {Antes, ative a lista de sites oficiais do país. Ela está na revisão da proposta, no alto desta tela, e a rota depende dela.} other {Não deu certo desta vez. Tente de novo.}}',
    /** A proposal's three lists, hand edits and the route's history (ADR-0031). */
    proposal: {
      title: 'Revisão da proposta',
      origin:
        '{origin, select, request {Os itens que a atualização pesquisou e conferiu, cada um com a página oficial e o trecho que o código achou nela.} edit {Esta versão edita um item à mão. Os outros itens vêm da proposta que ela corrige.} other {Esta versão não veio de um pedido de atualização, então não tem as três listas. Você ainda pode editar um item à mão.}}',
      list: '{list, select, confirmed {Confirmados} divergent {Divergentes} other {Não confirmados}}',
      listLead:
        '{list, select, confirmed {O trecho está na página e o validador confirmou o valor.} divergent {O validador ou o código acharam um problema. Leia o motivo.} other {Ninguém conseguiu confirmar. Não é erro: abra a página oficial e confira você.}}',
      empty: 'Nenhum item.',
      edited: 'Editado à mão',
      quote: 'Trecho da página oficial',
      opensSite: '(abre o site oficial)',
      reason:
        '{reason, select, validator_contradicts {O validador leu o trecho e achou que ele não confirma o valor.} validator_cannot_tell {O validador não conseguiu dizer se o trecho confirma o valor.} no_source_cited {Este item não cita nenhuma fonte oficial.} no_page_read {Nenhuma página deste item abriu.} not_answered {A pesquisa não citou nenhum trecho para este item.} quote_count {A pesquisa não citou nenhum trecho, ou citou trechos demais.} url_not_cited {O trecho veio de uma página que este item não cita.} page_not_read {A página não abriu.} page_cut {A página não foi lida inteira, então o trecho não basta.} quote_length {O trecho é curto ou longo demais.} quote_not_on_page {O trecho não está na página.} echoes_address {O trecho só repete o endereço da página.} value_not_in_quote {O trecho não traz os valores deste item.} list_pending {A lista de sites oficiais do país ainda não foi ativada, então nada desta versão conta como confirmado.} other {Não deu para conferir.}}',
      loadFailure: 'Não conseguimos carregar a revisão desta versão.',
      edit: 'Editar item',
      editTitle: 'Editar um item à mão',
      editLead:
        'Escreva o item como ele deve ficar, com a página oficial e o trecho que o confirma. O Arca abre a página, procura o trecho e roda os casos da versão. Se tudo passar, nasce uma nova versão proposta que corrige esta. Nada muda até você aprovar.',
      editItem: 'Item',
      editContent: 'O item, em JSON',
      editUrl: 'Endereço da página oficial',
      editSourceTitle: 'Nome da página',
      editQuote: 'Trecho da página que confirma o item',
      editSave: 'Conferir e salvar',
      editSaving: 'Abrindo a página e rodando os casos…',
      editStored: 'Pronto. A correção virou a versão {number}, que espera a sua aprovação.',
      editOpen: 'Abrir a versão {number}',
      editRefused:
        'O Arca não salvou. Ajuste o que está abaixo e tente de novo. Os motivos vêm das checagens do código, em inglês:',
      editFailure:
        '{reason, select, limited {Muitas correções seguidas. Espere um pouco e tente de novo.} update_live {Há uma atualização desta rota em andamento. Espere ela terminar.} version_taken {Outra versão desta rota foi salva enquanto você editava. Abra a mais nova e tente de novo.} already_rejected {Esta versão foi recusada e não pode ser corrigida.} not_found {O Arca não achou este item nesta versão.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu para salvar. Tente de novo.}}',
      history: 'Histórico da rota',
      historyVersion: 'Versão {number}, a partir de {date}',
      thisVersion: 'esta versão',
      superseded: 'substituída',
      domainList: {
        title: 'Lista de sites oficiais de {country}',
        lead: 'O Arca ainda não tinha sites oficiais para este país. Esta é a primeira lista: cada site vem com a página de um registro oficial onde o código achou o nome dele. Ative a lista antes da rota. Enquanto ela não estiver ativa, nenhum item da rota conta como confirmado.',
        issuer: 'Quem publica: {issuer}',
        proof: 'Achado em',
        proofTitle: 'Nome da página, segundo o Arca: {title}',
        state: '{state, select, active {Ativa} rejected {Recusada} other {Espera a sua decisão}}',
        activateLead:
          'Ao ativar, o Arca passa a ler estes sites como oficiais para {country}, nesta rota e nas próximas.',
      },
    },
    /** A comparison version: criteria and country data for comparing destinations (ADR-0026). */
    comparison: {
      meta: 'Dados da comparação de destinos',
      firstVersion: 'É a primeira versão destes dados, então não há com o que comparar.',
      criteria: 'Critérios',
      indicators: 'Indicadores dos países',
      kind: '{kind, select, indicator {nota calculada pelo indicador} category {nota por categoria} other {nota dada por cada pessoa}}',
      defaultWeight: 'peso inicial {weight} de 5',
      anchors:
        'Lê {indicator}: {zeroAt} vale nota 0 e {tenAt} vale nota 10. O que fica no meio ganha nota proporcional.',
      tokenScores: 'Lê {indicator}: {scores}.',
      tokenScore: '{token} vale {score}',
      valuesCaption: 'Valores de {title} por país',
      country: 'País',
      value: 'Valor',
      before: 'Antes',
      source: 'Site da fonte',
      valueInYear: '{value} ({year})',
      noPrevious: 'novo',
      removed: 'Perderam o valor nesta versão: {countries}.',
      activateLead:
        'Ao ativar, a comparação de destinos passa a usar estes critérios e valores para todas as pessoas que usam a comparação.',
      rejectFallback:
        '{fallback, select, none {Hoje a comparação usa esta versão. Se recusar, ela fica sem dados de países até você ativar outra.} other {Hoje a comparação usa esta versão. Se recusar, ela volta para a versão {number}.}}',
    },
    factOf: '{fact} {target}',
    target: {
      current: 'da pessoa avaliada',
      principal: 'do requerente principal',
      unit: 'da unidade',
      edge: 'do vínculo',
      firstEdge: 'do primeiro vínculo do caminho',
      lineage: 'do elo da linha de ascendência',
      ancestor: 'do ascendente',
      workPeriod: 'do trabalho',
      qualification: 'da formação',
      registration: 'do registro profissional',
      jobOffer: 'da oferta de emprego',
      residencePeriod: 'do período de residência',
    },
    fact: {
      person: {
        birthDate: 'data de nascimento',
        ageYears: 'idade em anos',
        citizenships: 'cidadanias',
        citizenshipsFromBirth: 'cidadanias desde o nascimento',
        residenceCountry: 'país onde mora',
        educationLevel: 'escolaridade',
        monthlyActiveIncome: 'renda mensal do trabalho',
        monthlyPassiveIncome: 'renda mensal sem trabalho (aluguel, aposentadoria, investimentos)',
        liquidAssets: 'bens fáceis de transformar em dinheiro',
        visaRefusals: 'vistos negados',
        dependsOnPrincipal: 'depende do requerente principal',
        studying: 'está estudando',
        hasSpouse: 'tem cônjuge',
        hasPartner: 'tem companheiro ou companheira',
        temporaryJobOfferSectors: 'setores das ofertas de trabalho temporário',
      },
      unit: {
        liquidAssets: 'soma dos bens fáceis de transformar em dinheiro',
      },
      edge: {
        parentKind: 'tipo de filiação',
        custody: 'guarda',
        start: 'início',
        ageAtStart: 'idade no início',
        custodyStart: 'início da guarda',
        end: 'fim',
        dependsOnLinkedPerson: 'depende da outra pessoa',
      },
      lineage: {
        generation: 'geração',
        edgeKind: 'tipo de filiação',
        childBirthDate: 'nascimento do filho',
        citizenshipsAtChildBirth: 'cidadanias no nascimento do filho',
      },
      qualification: {
        level: 'nível',
        field: 'área de formação',
        country: 'país que emitiu',
        completed: 'conclusão',
      },
      registration: {
        country: 'país do registro',
        occupation: 'ocupação',
        since: 'data do registro',
      },
      workPeriod: {
        employerCountry: 'país da empresa',
        workplaceCountry: 'país de onde a pessoa atua',
        relation: 'forma de contratação',
        occupation: 'ocupação',
        capacity: 'cargo de chefia',
        fullTime: 'tempo integral',
        start: 'início',
        end: 'fim',
        business: {
          country: 'país da empresa própria',
          operatingSince: 'início das atividades da empresa própria',
          employees: 'funcionários da empresa própria',
        },
      },
      jobOffer: {
        country: 'país da oferta',
        sector: 'área da oferta',
        temporary: 'oferta temporária',
        occupation: 'ocupação da oferta',
        annualSalary: 'salário bruto por ano',
        sponsored: 'patrocínio da empresa para o visto',
      },
      residencePeriod: {
        country: 'país',
        basis: 'situação legal',
        start: 'início',
        end: 'fim',
      },
    },
    collection: {
      unit: {
        members: 'as pessoas da unidade',
        dependents: 'os dependentes da unidade',
      },
      person: {
        workPeriods: 'os trabalhos da pessoa avaliada',
        qualifications: 'as formações da pessoa avaliada',
        registrations: 'os registros profissionais da pessoa avaliada',
        jobOffers: 'as ofertas de emprego da pessoa avaliada',
        residencePeriods: 'os períodos de residência da pessoa avaliada',
      },
      principal: {
        ancestors: 'os ascendentes do requerente principal',
        workPeriods: 'os trabalhos do requerente principal',
        qualifications: 'as formações do requerente principal',
        registrations: 'os registros profissionais do requerente principal',
        jobOffers: 'as ofertas de emprego do requerente principal',
        residencePeriods: 'os períodos de residência do requerente principal',
      },
      lineage: {
        links: 'os elos da linha de ascendência',
      },
    },
    step: {
      spouse: 'cônjuge',
      partner: 'companheiro ou companheira',
      child: 'filho ou filha',
      parent: 'pai ou mãe',
    },
    op: {
      bool: '{value, select, true {Sempre vale} other {Nunca vale}}',
      unmodeled: 'Situação que a regra não descreve (fica em aberto)',
      int: '{value}',
      decimal: '{value}',
      money: '{amount}',
      date: '{date}',
      token: '“{value}”',
      tokens: '{values}',
      set: 'grupo de países “{id}”',
      fact: '{fact}',
      eq: 'é igual a',
      ne: 'é diferente de',
      lt: 'é menor que',
      lte: 'é menor ou igual a',
      gt: 'é maior que',
      gte: 'é maior ou igual a',
      in: 'está em',
      intersects: 'tem algum item em comum com',
      within: 'não tem itens fora de',
      all: 'Todas estas valem',
      any: 'Pelo menos uma destas vale',
      not: 'Isto não vale',
      add: 'Soma de',
      sub: 'Diferença entre',
      mul: 'Multiplicado por {by}',
      min: 'O menor entre',
      max: 'O maior entre',
      convert: 'Convertido para {currency}',
      since: 'Já faz pelo menos {duration} desde',
      count: 'Quantidade, entre {over}{generations},',
      some: 'Pelo menos um item, entre {over}{generations},',
      every: 'Cada item, entre {over}{generations},',
      sum: 'Soma, entre {over}{generations},',
      covers:
        '{continuous, select, true {Pelo menos {atLeast} sem interrupção} other {Pelo menos {atLeast} no total}}{windowed, select, true { nos últimos {window}} other {}}, entre {over},',
    },
    where: 'em que:',
    ofValue: 'do valor:',
    generations: ' (até {generations, plural, one {# geração} other {# gerações}})',
  },
  /** The account's passkeys and the sessions each signed in (spec 0003, R4). */
  devices: {
    title: 'Dispositivos',
    lead: 'Aqui estão as chaves de acesso da sua conta e os dispositivos que entraram com cada uma. Se não reconhecer algum, desconecte.',
    signIn: 'Entre para ver seus dispositivos.',
    addTitle: 'Nova chave de acesso',
    addLead:
      'Crie uma para entrar por outro celular ou computador. Ela só passa a valer {hours} horas depois: se alguém criar uma sem você saber, dá tempo de cancelar.',
    add: 'Adicionar chave de acesso',
    waiting: 'Confirme no seu dispositivo para continuar.',
    done: '{done, select, added {Chave criada. Ela passa a valer daqui a {hours} horas.} sessionRevoked {Dispositivo desconectado.} passkeyRevoked {Chave removida. Os dispositivos que entraram com ela foram desconectados.} pendingCancelled {Chave nova cancelada.} recoveryCancelled {Recuperação cancelada. O código de recuperação deixou de valer, então gere um novo kit de recuperação.} othersRevoked {Os outros dispositivos foram desconectados.} other {}}',
    failure:
      '{reason, select, cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} not_found {Isso não está mais na sua lista. Atualize a página.} last_active {Esta é a única chave que já vale na sua conta. Crie outra e espere ela valer antes de remover esta.} refused {Não deu para salvar a chave nova. Tente de novo.} limited {Muitas tentativas. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
    listTitle: 'Suas chaves de acesso',
    listFailure: 'Não conseguimos carregar seus dispositivos agora.',
    retry: 'Tentar de novo',
    passkey: 'Chave de acesso',
    passkeyCreated: 'Chave de acesso criada em {created}',
    thisPasskey: 'Você entrou neste dispositivo com esta chave.',
    pending: 'Chave nova. Passa a valer em {activeFrom}. Se não foi você que criou, cancele agora.',
    sessionsOf: 'Dispositivos que entraram com esta chave',
    sessionDevice: '{browser} · {os}',
    sessionTimes: 'Entrou em {created}. Último uso em {lastUsed}.',
    thisDevice: 'Este dispositivo',
    revokeSession: 'Desconectar este dispositivo',
    revokePasskey: 'Remover esta chave',
    cancelPending: 'Cancelar esta chave',
    recoveryPasskey:
      'Nova chave de acesso (recuperação). Passa a valer em {activeFrom}. Se não foi você, cancele agora.',
    cancelRecovery: 'Cancelar a recuperação',
    restricted:
      'Enquanto a recuperação da conta estiver pendente, você só pode cancelar a chave criada por ela.',
    revokeOthers: 'Desconectar todos os outros dispositivos',
    rotateOffer:
      'A chave de acesso que você removeu pode ter aberto o seu cofre. Troque a chave do cofre e passe os seus documentos para a chave nova.',
    rotateLink: 'Trocar a chave do cofre',
  },
  /** The account part of the recovery kit (spec 0003, R6): shown once, printed or written down. */
  recoveryKit: {
    title: 'Seu kit de recuperação',
    lead: 'Se um dia você perder todas as suas chaves de acesso, este código, junto com um link que mandamos por email, devolve o acesso à sua conta. Ele aparece uma vez só.',
    show: 'Mostrar meu código',
    replace: 'Gerar um novo código',
    replaceLead:
      'O código aparece uma vez só, então não dá para mostrar o mesmo de novo. Gerar um novo faz o anterior parar de valer. Para isso, confirme com a sua chave de acesso.',
    savedLead: 'Seu código de recuperação está guardado. Por segurança, ele não aparece de novo.',
    codeLabel: 'Código de recuperação',
    keep: 'Imprima esta página, anote o código à mão ou salve num gerenciador de senhas diferente do que guarda as suas chaves de acesso. Guarde num lugar seguro.',
    print: 'Imprimir',
    copy: 'Copiar o código',
    copied: 'Copiado',
    copyFailure: 'Não deu para copiar. Anote à mão.',
    download: 'Baixar como arquivo de texto',
    downloadWarning:
      'Um arquivo de texto pode parar numa pasta sincronizada, como iCloud, Google Drive ou OneDrive, e aí o código fica guardado na nuvem. Se puder, prefira imprimir, anotar ou salvar num gerenciador de senhas.',
    downloadAnyway: 'Baixar mesmo assim',
    fileName: 'arca-codigo-de-recuperacao.txt',
    fileText:
      'Código de recuperação do Arca\n\n{code}\n\nUse este código junto com o link de recuperação que o Arca manda por email. Quem tiver o código e o seu email consegue entrar na sua conta, então guarde num lugar seguro.',
    saved: 'Guardei o código num lugar seguro',
    finish: 'Continuar',
    waiting: 'Confirme no seu dispositivo para continuar.',
    signIn: 'Entre para ver o seu kit de recuperação.',
    failure:
      '{reason, select, cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} limited {Muitas tentativas. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
  },
  /** The vault (spec 0005, R2): set up, opened with a passkey or the vault recovery secret, closed. */
  vault: {
    title: 'Cofre',
    lead: 'O cofre guarda os seus documentos trancados com uma chave que só existe nos seus dispositivos. Nem o Arca consegue ler o que está lá dentro.',
    signIn: 'Entre para abrir o seu cofre.',
    statusFailure: 'Não conseguimos ver o seu cofre agora. Atualize a página para tentar de novo.',
    setUpLead:
      'Você ainda não tem um cofre. Ao criar, o Arca gera a chave do cofre aqui no seu dispositivo e um segredo de recuperação, que você guarda junto com o kit de recuperação.',
    setUp: 'Criar meu cofre',
    unlockLead: 'O cofre está fechado. Para abrir, confirme com a sua chave de acesso.',
    unlock: 'Abrir o cofre',
    waiting: 'Confirme no seu dispositivo para continuar.',
    /** A new secret was sent and no answer came back, so nobody knows yet if it was stored. */
    unanswered:
      'Ainda não sabemos se o cofre foi salvo. Deixe esta tela aberta: se deu certo, o segredo de recuperação aparece aqui. Se não deu, é só tentar de novo.',
    askAgain: 'Conferir com a chave de acesso',
    secretLead:
      'Neste dispositivo, a sua chave de acesso ainda não abre o cofre. Digite o segredo de recuperação do cofre, o que está no seu kit de recuperação. Você só precisa fazer isso uma vez aqui.',
    secretSubmit: 'Abrir com o segredo',
    /** Offered where only the secret opens the vault, for a vault with nothing in it. */
    reset: {
      open: 'Não tenho o segredo',
      lead: 'Se o seu cofre está vazio, dá para apagar e criar outro, com chave e segredo novos. Se ele já tem documentos, o Arca não apaga: tente abrir em um dispositivo onde o cofre já abria.',
      shared:
        'Os documentos que outras pessoas compartilham com você voltam a abrir quando elas salvarem o compartilhamento de novo.',
      confirm: 'Apagar o cofre vazio',
      back: 'Voltar',
    },
    resealPending:
      'Seu kit de recuperação mudou e ainda falta um novo segredo de recuperação do cofre. Abra o cofre para criar o novo. Até lá, o segredo antigo continua valendo.',
    resealLead:
      'Crie agora o novo segredo de recuperação do cofre. Quando ele estiver pronto, o segredo antigo deixa de abrir o cofre.',
    reseal: 'Criar o novo segredo',
    unsavedPending:
      'Você não confirmou que guardou o segredo de recuperação do cofre. Abra o cofre para criar outro. Se você anotou o segredo, ele vale até lá.',
    unsavedLead:
      'Você não confirmou que guardou o último segredo de recuperação do cofre. Crie outro e guarde. O anterior deixa de abrir o cofre.',
    unsavedLater: 'Deixar para depois',
    resealRotateLead:
      'Como a conta foi recuperada, o melhor é trocar a chave do cofre. Você recebe o novo segredo de recuperação do cofre do mesmo jeito, e a chave antiga para de abrir os seus documentos assim que eles passarem para a nova.',
    resealOnly: 'Só criar o novo segredo',
    opened:
      'O cofre está aberto neste dispositivo. Ele fecha sozinho depois de {minutes} minutos sem uso.',
    lock: 'Fechar o cofre',
    rotateLead:
      'Se você perdeu um dispositivo ou acha que alguém pode ter a chave do cofre, troque a chave. Você recebe um novo segredo de recuperação do cofre, e o antigo deixa de valer. Os seus documentos passam para a chave nova quando você tocar em “Passar para a chave nova”. Os que outras pessoas compartilham com você continuam abrindo com a chave antiga até elas salvarem de novo com a chave nova.',
    rotate: 'Trocar a chave do cofre',
    rotationDue:
      'Uma chave de acesso foi removida ou a conta foi recuperada. Troque a chave do cofre e passe os seus documentos para a chave nova.',
    failure:
      '{reason, select, cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} wrong_secret {Esse segredo não abre o cofre. Confira e tente de novo.} wrong_identity {A chave aberta não é a do seu cofre atual. Atualize a página e tente de novo.} exists {O seu cofre já foi criado em outro dispositivo. Atualize a página.} changed {O cofre mudou em outro dispositivo. Atualize a página e tente de novo.} has_documents {Não dá para recomeçar o cofre, porque ele já tem documentos que só a chave do cofre atual abre.} rotated_unopened {Antes, abra neste dispositivo a chave antiga do cofre, logo abaixo. Depois tente de novo.} sharing_invalid {A lista de compartilhamento não confere com o seu cofre. Resolva isso antes de trocar a chave.} limited {Muitas tentativas. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
    /** The open vault's documents (spec 0005, R4); names are sealed and opened on the device. */
    documents: {
      title: 'Documentos',
      add: 'Adicionar documento',
      cannotPick:
        'Este navegador não deixa escolher arquivos. Abra o Arca em um navegador atualizado.',
      working: 'Aguarde um instante…',
      emptyTitle: 'O cofre está vazio',
      empty:
        'Passaportes, certidões e diplomas guardados aqui ficam trancados, e só a chave do cofre abre.',
      listFailure: 'Não conseguimos carregar os documentos agora.',
      retry: 'Tentar de novo',
      details: '{size} · adicionado em {created}',
      sharedWithYou: 'Compartilhado com você',
      sharedWith:
        '{count, plural, one {Compartilhado com 1 pessoa} other {Compartilhado com # pessoas}}',
      unnamed: 'Documento que este cofre não consegue abrir',
      stale:
        '{count, plural, one {1 documento seu ainda usa a chave antiga do cofre.} other {# documentos seus ainda usam a chave antiga do cofre.}}',
      move: 'Passar para a chave nova',
      unopened:
        'Alguns documentos não abriram com a chave atual do cofre. Se a chave foi trocada há pouco, eles ainda abrem com a chave antiga.',
      openRetained: 'Abrir com a chave antiga',
      retainedSecretLead:
        'Neste dispositivo, a sua chave de acesso não abre a chave antiga. Digite o segredo de recuperação do cofre, o do kit mais recente.',
      retainedSecretSubmit: 'Abrir a chave antiga',
      fallbackName: 'documento',
      save: 'Baixar',
      delete: 'Apagar',
      /** Sharing one document (spec 0005, R4): who gets it, each with their key's fingerprint. */
      share: {
        open: 'Compartilhar',
        close: 'Fechar',
        legend: 'Com quem compartilhar “{name}”',
        lead: 'Marque quem pode abrir este documento. Desmarcar tira o acesso. Antes de compartilhar com alguém pela primeira vez, confira com a pessoa, ao vivo ou por telefone, se a impressão digital da chave do cofre dela é a mesma que aparece aqui.',
        fingerprint: 'Impressão digital da chave: {fingerprint}',
        newFingerprint: 'Impressão digital da chave nova: {fingerprint}',
        trust:
          '{trust, select, new {Primeiro compartilhamento com esta pessoa. Confira a impressão digital com ela.} changed {A chave do cofre desta pessoa mudou. Enquanto você não aceitar a chave nova, o compartilhamento continua usando a antiga. Confira a impressão digital nova com ela antes de aceitar.} accepted {Você aceitou a chave nova. Ela passa a valer quando você salvar.} no_vault {Esta pessoa ainda não criou o cofre dela.} other {}}',
        acceptKey: 'Aceitar a chave nova',
        keepPinned: 'Manter a chave antiga',
        unconfirmed:
          '{count, plural, one {O servidor diz que 1 pessoa tem acesso a este documento sem que você tenha confirmado. Ao salvar, só fica quem estiver marcado aqui.} other {O servidor diz que # pessoas têm acesso a este documento sem que você tenha confirmado. Ao salvar, só fica quem estiver marcado aqui.}}',
        summary:
          '{count, plural, =0 {Ao salvar, só você vai conseguir abrir este documento.} one {Ao salvar, você e mais 1 pessoa vão conseguir abrir este documento.} other {Ao salvar, você e mais # pessoas vão conseguir abrir este documento.}}',
        save: 'Salvar',
        noLinks:
          'Você ainda não tem ninguém conectado. Quando alguém que você convidou tiver a conta confirmada, a pessoa aparece aqui.',
        invite: 'Convidar alguém',
        loadFailure: 'Não conseguimos carregar com quem você compartilha agora.',
        invalid:
          'A lista de compartilhamento guardada no servidor não confere com o seu cofre. Por segurança, compartilhar fica desligado até isso ser resolvido.',
        rolledBack:
          'A lista de compartilhamento guardada no servidor é mais antiga do que uma que este dispositivo já viu. Isso pode acontecer depois de uma restauração do servidor. Confira abaixo com quem cada documento está compartilhado antes de seguir.',
        rolledBackList: 'Compartilhamentos nesta lista',
        rolledBackItem: '{name}: {people}',
        rolledBackEmpty: 'Nesta lista, nenhum documento está compartilhado com ninguém.',
        unlinked: 'alguém que não está mais conectado a você',
        confirmState: 'Conferi, pode usar esta lista',
      },
      /** Document countries: the destinations an owner files documents under, as a label. */
      countries: {
        label: 'Países',
        lead: 'Separe os documentos pelo país de destino. O mesmo documento pode ficar em mais de um país, e o arquivo fica guardado uma vez só.',
        all: 'Todos',
        allTitle: 'Todos os documentos',
        unfiled: 'Sem país',
        tally: '{count, plural, one {documento} other {documentos}}',
        choose: 'Escolher um país',
        chooseLabel: 'Separar documentos para qual país?',
        countryLead:
          'O que você adicionar aqui já entra neste país. Um documento que serve para outro país também pode ficar nos dois.',
        emptyCountry:
          'Nenhum documento neste país ainda. Adicione um novo ou traga um que já está no cofre.',
        emptyUnfiled: 'Todos os documentos do cofre já estão em algum país.',
        bring: 'Trazer do cofre',
        bringLegend: 'Marque os documentos do cofre que você também vai usar neste país.',
        bringNone: 'Todos os seus documentos já estão neste país.',
        bringLimit: 'Dá para trazer até {count} documentos de cada vez.',
        bringSubmit:
          '{count, plural, =0 {Trazer} one {Trazer 1 documento} other {Trazer # documentos}}',
        bringCancel: 'Cancelar',
        of: 'Países deste documento',
        remove: 'Tirar {country} deste documento',
        useIn: 'Usar em outro país',
        useInLabel: 'Usar “{name}” em qual país?',
      },
      done: '{done, select, added {Documento guardado no cofre.} saved {Documento baixado neste dispositivo.} deleted {Documento apagado.} shared {Compartilhamento salvo.} confirmed {Lista de compartilhamento confirmada.} moved {Pronto, seus documentos já usam a chave nova.} opened {A chave antiga está aberta neste dispositivo.} brought {Documentos trazidos do cofre para este país.} filed {País adicionado ao documento.} unfiled {País tirado do documento. O arquivo continua no cofre.} other {Pronto.}}',
      failure:
        '{reason, select, too_large {Esse arquivo passa de {maxSize}, o limite de cada documento.} quota {O cofre está cheio. Cabem até {maxDocuments} documentos ou {maxBytes}.} changed {O cofre mudou em outro dispositivo. Atualize a página e tente de novo.} not_opened {Não deu para abrir esse documento. O arquivo guardado não é o que deveria ser.} unconfirmed {Sua conta ainda espera a confirmação de quem convidou você. Depois disso, você pode guardar documentos.} not_shared {O compartilhamento não foi salvo. Alguém pode ter perdido a conexão com você. Atualize a página e tente de novo.} sharing_invalid {Compartilhar está desligado porque a lista de compartilhamento não confere.} nothing_retained {Este cofre não tem chave antiga para abrir.} wrong_secret {Esse segredo não abre a chave antiga. Confira e tente de novo.} cancelled {Não deu para confirmar com a chave de acesso. Tente de novo quando quiser.} limited {Muitas tentativas. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} other {Não deu certo desta vez. Tente de novo.}}',
    },
    /** The vault part of the recovery kit (spec 0003, R6): shown once, after the check. */
    kit: {
      lead: 'Este é o segundo item do seu kit de recuperação. Ele aparece uma vez só.',
      codeLabel: 'Segredo de recuperação do cofre',
      copy: 'Copiar o segredo',
      keep: 'Guarde junto com o código de recuperação da conta, do mesmo jeito: impresso, anotado à mão ou num gerenciador de senhas diferente do que guarda as suas chaves de acesso. Se você perder todas elas, só este segredo abre o cofre.',
      fileName: 'arca-segredo-do-cofre.txt',
      fileText:
        'Segredo de recuperação do cofre do Arca\n\n{code}\n\nEste segredo abre o seu cofre quando nenhuma chave de acesso consegue. Quem tiver o segredo e entrar na sua conta consegue ler os seus documentos, então guarde num lugar seguro.',
      saved: 'Guardei o segredo num lugar seguro',
      replaced:
        'O cofre mudou em outro dispositivo enquanto este segredo estava na tela. O segredo que você acabou de guardar não abre o cofre: pode jogar fora.',
      replacedContinue: 'Voltar ao cofre',
    },
  },
  /** Account recovery (spec 0003, R6): the emailed link, the recovery code, the new passkey. */
  recover: {
    request: {
      title: 'Recuperar a conta',
      lead: 'Perdeu todas as suas chaves de acesso? Digite o email da sua conta. Vamos mandar um link que, junto com o seu código de recuperação, deixa você criar uma chave nova.',
      email: 'Email',
      submit: 'Enviar o link',
      sending: 'Enviando…',
      sent: 'Se esse email tiver uma conta no Arca, o link já está a caminho. Ele vale por {minutes} minutos.',
      failure:
        '{reason, select, email_unavailable {O Arca ainda não consegue mandar emails. Tente de novo mais tarde.} limited {Muitas tentativas por esta conexão. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} closed {O Arca ainda não abriu. Tente de novo mais tarde.} other {Não deu certo desta vez. Tente de novo.}}',
    },
    code: {
      title: 'Digite o seu código de recuperação',
      lead: 'É o código do seu kit de recuperação, o que você imprimiu ou anotou. Pode digitar com ou sem espaços.',
      label: 'Código de recuperação',
      submit: 'Continuar',
      checking: 'Conferindo o código…',
      failure:
        '{reason, select, expired {Este link não vale mais. Peça um novo.} invalid_code {Esse código não confere. Confira e tente de novo. Depois de alguns erros, a recuperação fica bloqueada por 24 horas.} locked {Muitos códigos errados. A recuperação desta conta ficou bloqueada por 24 horas.} limited {Muitas tentativas por esta conexão. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} closed {O Arca ainda não abriu. Tente de novo mais tarde.} other {Não deu certo desta vez. Tente de novo.}}',
    },
    newLink: 'Pedir um novo link',
    newCode: {
      title: 'Seu novo código de recuperação',
      lead: 'O código que você digitou acabou de ser usado e não vale mais. Guarde este novo antes de continuar: ele aparece uma vez só.',
    },
    passkey: {
      title: 'Crie a sua chave de acesso nova',
      lead: 'O seu celular ou computador vai pedir para salvar uma chave de acesso para o Arca. Ela só passa a valer {hours} horas depois. Até lá, avisamos você por email, e os dispositivos que já estavam na sua conta mostram um aviso e podem cancelar se não foi você.',
      submit: 'Criar chave de acesso',
      waiting: 'Confirme no seu dispositivo para continuar.',
      failure:
        '{reason, select, expired {O tempo para criar a chave acabou, e o código novo deixou de valer. Se ainda tiver a conta aberta em algum dispositivo, gere um novo kit de recuperação por lá.} cancelled {Não deu para criar a chave de acesso. Tente de novo quando quiser.} refused {Não deu para salvar a chave nova. Tente de novo.} unavailable {Este navegador não aceita chaves de acesso. Abra o link em um navegador atualizado, como Chrome, Safari, Edge ou Firefox.} limited {Muitas tentativas por esta conexão. Espere um pouco e tente de novo.} unreachable {Não conseguimos falar com o Arca agora. Confira a internet e tente de novo.} closed {O Arca ainda não abriu. Tente de novo mais tarde.} other {Não deu certo desta vez. Tente de novo.}}',
    },
    done: {
      title: 'Chave nova criada',
      lead: 'Ela passa a valer daqui a {hours} horas. Depois disso, entre no Arca com ela. Os dispositivos que já estavam na sua conta ficam limitados até lá e depois são desconectados.',
      signIn: 'Entrar no Arca',
    },
  },
  /** Coarse device families, as sessions record them (spec 0003, R4). */
  device: {
    browser:
      '{browser, select, edge {Edge} samsung_internet {Samsung Internet} opera {Opera} firefox {Firefox} chrome {Chrome} safari {Safari} other {não identificado}}',
    os: '{os, select, ios {iOS} ipados {iPadOS} android {Android} chromeos {ChromeOS} windows {Windows} macos {macOS} linux {Linux} other {não identificado}}',
  },
  /**
   * Notices by email (spec 0003, R7 and R8; ADR-0044): generic text and one link, nothing personal
   * beyond the address it goes to, but the catalog route a rule update names. `when` is already
   * formatted in Brasília time.
   */
  email: {
    link: 'Abrir o Arca: {url}',
    signature: 'Equipe Arca',
    /** The link that opens the first account's registration; it carries a one-time token. */
    enrollment: {
      subject: 'Seu link para criar a conta no Arca',
      body: 'Use o link abaixo para criar sua conta no Arca com uma chave de acesso. Ele vale por 30 minutos e funciona uma vez só. Na página, digite o código de cadastro que você guardou. Se não foi você que pediu, pode ignorar este email.',
      link: 'Criar a conta: {url}',
    },
    /** The link that opens a recovery; it carries a one-time token and is useless without the code. */
    recovery: {
      subject: 'Seu link para recuperar a conta no Arca',
      body: 'Use o link abaixo para recuperar sua conta no Arca. Ele vale por {minutes} minutos e funciona uma vez só. Na página, digite o código de recuperação que você guardou. Se não foi você que pediu, pode ignorar este email: sem o código, o link não abre a sua conta.',
      link: 'Recuperar a conta: {url}',
    },
    /** The link that opens an invite; it carries a one-time token and never names the inviter. */
    invite: {
      subject: 'Você recebeu um convite para o Arca',
      body: 'Uma pessoa que já usa o Arca convidou você para entrar. Use o link abaixo para criar sua conta com uma chave de acesso. Ele vale por {hours} horas e funciona uma vez só. Na página, você vê quem mandou o convite. Se não esperava por isso, pode ignorar este email.',
      link: 'Aceitar o convite: {url}',
    },
    notice: {
      passkey_added: {
        subject: 'Nova chave de acesso na sua conta',
        body: 'Uma nova chave de acesso foi adicionada à sua conta Arca em {when} (horário de Brasília). Ela só começa a funcionar daqui a 24 horas. Se não foi você, cancele essa chave em Dispositivos antes disso.',
      },
      new_sign_in: {
        subject: 'Nova entrada na sua conta',
        body: 'Alguém entrou na sua conta Arca em {when} (horário de Brasília). Navegador: {browser}. Sistema: {os}. É a primeira vez que essa chave de acesso entra por esse navegador ou sistema. Se foi você, não precisa fazer nada. Se não foi, encerre a sessão e remova a chave em Dispositivos.',
      },
      passkey_revoked: {
        subject: 'Uma chave de acesso foi removida',
        body: 'Uma chave de acesso foi removida da sua conta Arca em {when} (horário de Brasília), e as sessões abertas com ela foram encerradas. Se não foi você, entre no Arca e confira seus dispositivos.',
      },
      pending_passkey_cancelled: {
        subject: 'Chave de acesso pendente cancelada',
        body: 'A chave de acesso que ainda esperava as 24 horas para funcionar foi cancelada em {when} (horário de Brasília). Ela não vai funcionar na sua conta.',
      },
      invite_accepted: {
        subject: 'Seu convite foi aceito',
        body: 'Uma pessoa aceitou o seu convite para o Arca em {when} (horário de Brasília). A conta dela fica limitada até você confirmar. Entre no Arca, confira o email da conta em Convites e confirme só se for mesmo quem você convidou.',
      },
      deletion_requested: {
        subject: 'Pedido para excluir sua conta',
        body: 'Recebemos em {when} (horário de Brasília) o pedido para excluir sua conta Arca. Todos os dispositivos foram desconectados. Passados 7 dias, a conta e os dados dela serão apagados. Se mudar de ideia, entre no Arca com sua chave de acesso e cancele antes disso. Se não foi você, entre e cancele agora.',
      },
      deletion_cancelled: {
        subject: 'Exclusão da conta cancelada',
        body: 'O pedido para excluir sua conta Arca foi cancelado em {when} (horário de Brasília). A conta continua como estava. Se não foi você, entre no Arca e confira seus dispositivos.',
      },
      account_erased: {
        subject: 'Sua conta foi excluída',
        body: 'Sua conta Arca e os dados dela foram apagados em {when} (horário de Brasília). Não vamos mais mandar emails sobre esta conta.',
      },
      inactivity_warning: {
        subject: 'Sua conta Arca vai ser apagada por falta de uso',
        body: 'Sua conta Arca está há 3 anos sem nenhum acesso. Por isso, a conta e os dados dela serão apagados em {dueAt} (horário de Brasília), sem volta. Para manter tudo, é só entrar no Arca com sua chave de acesso antes dessa data. Aviso enviado em {when} (horário de Brasília).',
      },
      recovery_kit_regenerated: {
        subject: 'Novo kit de recuperação',
        body: 'Um novo kit de recuperação foi gerado para sua conta Arca em {when} (horário de Brasília). O código de recuperação antigo deixou de valer. Se não foi você, entre no Arca e confira seus dispositivos.',
      },
      recovery_started: {
        subject: 'Pedido de recuperação da sua conta',
        body: 'Alguém pediu para recuperar sua conta Arca em {when} (horário de Brasília). Se foi você, siga o link do outro email que mandamos. Se não foi, sua conta continua segura, porque o pedido não dá acesso sem o seu código de recuperação.',
      },
      recovery_completed: {
        subject: 'Nova chave de acesso criada por recuperação',
        body: 'Uma chave de acesso foi criada pela recuperação da sua conta Arca em {when} (horário de Brasília). Ela começa a funcionar daqui a 24 horas e, até lá, suas sessões abertas só mostram um aviso sobre a recuperação. Se não foi você, cancele a recuperação no Arca com uma chave de acesso sua.',
      },
      recovery_locked: {
        subject: 'Recuperação bloqueada por 24 horas',
        body: 'O código de recuperação da sua conta Arca foi digitado errado várias vezes em {when} (horário de Brasília). Por segurança, a recuperação fica bloqueada pelas próximas 24 horas.',
      },
      ai_key_changed: {
        subject: 'Uma chave de API de IA mudou',
        body: 'Em {when} (horário de Brasília), alguém da lista de donos salvou ou removeu uma chave de API de IA no Arca. Se não foi você nem alguém que você conhece, revogue a chave no console do provedor, entre no Arca e confira os dispositivos.',
      },
      corrector_key_changed: {
        subject: 'A chave da sessão de correção mudou',
        body: 'Em {when} (horário de Brasília), alguém da lista de donos criou ou revogou a chave da sessão de correção do Arca. Se não foi você nem alguém que você conhece, entre no Arca e confira os dispositivos.',
      },
      rule_updated: {
        subject: 'A regra que o Arca apontou foi atualizada',
        body: 'Num relatório seu, o Arca desconfiou que a regra de {visa} ({country}) tinha mudado. Em {when} (horário de Brasília), quem administra o Arca aprovou a versão nova dessa regra. Abra a lista de relatórios e toque em “Escrever de novo” para ter um relatório com a regra atualizada.',
      },
      update_requested: {
        subject: 'Novo pedido de atualização de regra',
        body: 'Em {when} (horário de Brasília), alguém da família pediu no Arca a atualização de uma regra. O pedido espera você: entre no Arca, leia o que a pessoa mandou e libere ou recuse.',
      },
      correction_requested: {
        subject: 'Novo pedido de correção de regra',
        body: 'Em {when} (horário de Brasília), alguém da lista de donos mandou um pedido de correção de regra no Arca. Se ninguém da lista mandou, entre no Arca, feche o pedido e confira os dispositivos.',
      },
      admin_role_changed: {
        subject: 'Mudança nos administradores do Arca',
        body: 'Em {when} (horário de Brasília), uma conta ganhou ou perdeu o papel de administrador no Arca. Quem administra aprova as regras usadas nas análises. Se você não esperava por isso, entre no Arca e confira os administradores na área da família.',
      },
      sessions_revoked: {
        subject: 'Suas outras sessões foram encerradas',
        body: 'Todas as outras sessões da sua conta Arca foram encerradas em {when} (horário de Brasília). Só o dispositivo que fez isso continua conectado. Se não foi você, entre no Arca e confira seus dispositivos.',
      },
    },
  },
  /**
   * Notices on a device (spec 0005, R7; ADR-0044): the push carries only the code, and the service
   * worker shows this text, so nothing here may depend on details.
   */
  push: {
    fallback: { title: 'Aviso da sua conta Arca', body: 'Abra o Arca para ver o que mudou.' },
    passkey_added: {
      title: 'Nova chave de acesso na sua conta',
      body: 'Ela só começa a funcionar daqui a 24 horas. Se não foi você, cancele em Dispositivos.',
    },
    new_sign_in: {
      title: 'Nova entrada na sua conta',
      body: 'Alguém entrou na sua conta por um navegador ou sistema novo. Se não foi você, confira seus dispositivos.',
    },
    passkey_revoked: {
      title: 'Uma chave de acesso foi removida',
      body: 'As sessões abertas com ela foram encerradas. Se não foi você, confira seus dispositivos.',
    },
    pending_passkey_cancelled: {
      title: 'Chave de acesso pendente cancelada',
      body: 'A chave de acesso nova, que ainda aguardava as 24 horas, foi cancelada e não vai funcionar.',
    },
    invite_accepted: {
      title: 'Seu convite foi aceito',
      body: 'Confira o email da conta em Convites e confirme só se for mesmo quem você convidou.',
    },
    deletion_requested: {
      title: 'Pedido para excluir sua conta',
      body: 'Daqui a 7 dias, a conta e os dados dela serão apagados. Se não foi você, entre no Arca e cancele agora.',
    },
    deletion_cancelled: {
      title: 'Exclusão da conta cancelada',
      body: 'A conta continua como estava. Se não foi você, confira seus dispositivos.',
    },
    inactivity_warning: {
      title: 'Sua conta Arca vai ser apagada por falta de uso',
      body: 'Para manter a conta, entre no Arca com sua chave de acesso. A data está no email que mandamos.',
    },
    ai_key_changed: {
      title: 'Uma chave de API de IA mudou',
      body: 'Se não foi você, revogue a chave no console do provedor e confira os dispositivos.',
    },
    corrector_key_changed: {
      title: 'A chave da sessão de correção mudou',
      body: 'Se não foi você, confira os dispositivos.',
    },
    rule_updated: {
      title: 'A regra que o Arca apontou foi atualizada',
      body: 'Abra seus relatórios no Arca e escreva de novo para usar a regra nova.',
    },
    update_requested: {
      title: 'Novo pedido de atualização de regra',
      body: 'Alguém da família pediu a atualização de uma regra. Libere ou recuse no Arca.',
    },
    correction_requested: {
      title: 'Novo pedido de correção de regra',
      body: 'Se ninguém da lista de donos mandou, feche o pedido no Arca e confira os dispositivos.',
    },
    admin_role_changed: {
      title: 'Mudança nos administradores do Arca',
      body: 'Uma conta ganhou ou perdeu o papel de administrador. Se não esperava por isso, confira na área da família.',
    },
    recovery_kit_regenerated: {
      title: 'Novo kit de recuperação',
      body: 'O código de recuperação antigo deixou de valer. Se não foi você, confira seus dispositivos.',
    },
    recovery_started: {
      title: 'Pedido de recuperação da sua conta',
      body: 'Sem o seu código de recuperação, o pedido não abre a conta. Se foi você, siga o link do email.',
    },
    recovery_completed: {
      title: 'Nova chave de acesso criada por recuperação',
      body: 'Ela começa a funcionar daqui a 24 horas. Se não foi você, cancele a recuperação no Arca.',
    },
    recovery_locked: {
      title: 'Recuperação bloqueada por 24 horas',
      body: 'O código de recuperação da sua conta foi digitado errado várias vezes.',
    },
    sessions_revoked: {
      title: 'Suas outras sessões foram encerradas',
      body: 'Só o dispositivo que fez isso continua conectado. Se não foi você, confira seus dispositivos.',
    },
  },
  /** Section names in the account's data export (spec 0004 R8), one per registry entry. */
  dataExport: {
    masked: 'Protegido. Veja no Arca.',
    tables: {
      account: 'Conta',
      signInMethods: 'Formas de entrar',
      sessions: 'Sessões',
      passkeys: 'Chaves de acesso',
      passkeyWaits: 'Chaves de acesso em espera',
      passkeyCapabilities: 'Recursos das chaves de acesso',
      devices: 'Dispositivos',
      passkeyChallenges: 'Pedidos para adicionar chave de acesso',
      recoveryCode: 'Código de recuperação',
      recoveryLinks: 'Links de recuperação',
      recoveryAttempts: 'Tentativas de recuperação',
      stepUps: 'Confirmações com chave de acesso',
      stepUpChallenges: 'Pedidos de confirmação com chave de acesso',
      invites: 'Convites enviados',
      securityHistory: 'Histórico de segurança',
      knowledgeDecisions: 'Decisões sobre regras e dados de comparação (ativações e recusas)',
      adminGrants: 'Quando você virou administrador ou deixou de ser',
      accountLinks: 'Conexões entre contas',
      vaultDocuments: 'Documentos do cofre',
      vaultDocumentsSharedWithYou: 'Documentos compartilhados com você',
      vaultDocumentCountries: 'Países em que você separou seus documentos',
      vaultDocumentReplacements: 'Novas versões de documentos ainda não confirmadas',
      vaultDiscardedObjects: 'Arquivos de documentos apagados, aguardando a limpeza diária',
      vaultEnvelopes: 'Envelopes do cofre',
      vaultSharingState: 'Lista de compartilhamento do cofre',
      vaultRecipients: 'Destinatários do cofre',
      notificationChannels: 'Onde você recebe avisos',
      notificationMessages: 'Avisos enviados',
      notificationDeliveries: 'Entregas dos avisos',
      caseMembership: 'Sua participação no caso da família',
      casePeople: 'Pessoas de quem você cuida no caso',
      caseProfiles: 'Dados pessoais das pessoas de quem você cuida',
      caseFinances: 'Dados financeiros das pessoas de quem você cuida',
      caseFeudoLinks: 'Ligação das suas finanças com o resumo do Feudo',
      caseDependence: 'Quem depende financeiramente de quem',
      caseAssetShares: 'Participação nos bens',
      caseAssets: 'Bens',
      caseRelationships: 'Vínculos familiares',
      caseShares: 'Com quem você compartilhou dados',
      checklistMarks: 'O que você marcou nas listas de documentos',
      ruleReports: 'Avisos de regra errada que você enviou',
      correctionRequests: 'Pedidos de correção de regra que você enviou',
      correctionSources: 'Links, textos e arquivos dos seus pedidos de correção',
      correctionUploads: 'Arquivos que você anexou a pedidos de correção: tipo, tamanho e data',
      correctionEvents: 'O que aconteceu com seus pedidos de correção',
      correctorKeys: 'Quando você criou ou revogou a chave da sessão de correção',
      aiKeys: 'Quando você salvou ou removeu uma chave de API de IA',
      comparisonPreferences:
        'Suas escolhas em Comparar destinos: pesos, suas notas, critérios próprios e países ocultos',
      planMoves: 'As mudanças do plano da família em que a pessoa vai como requerente principal',
      planMoveDependents: 'As mudanças do plano da família em que a pessoa vai junto',
      familyBrief: 'O relato da família que você escreveu',
      answerProposals: 'Respostas que você deu no questionário de outras pessoas da família',
      familyReports: 'Os relatórios da família que você pediu',
      reportGrants: 'Relatórios da família compartilhados entre você e outra pessoa do caso',
      reportRequests: 'Seus pedidos de relatório da família',
      reportRuleRequests: 'Pedidos de atualização de regra feitos pelos seus relatórios',
    },
  },
  /** The country picker: a search over the countries, each with its flag. */
  countryPicker: {
    search: 'Buscar país',
    none: 'Nenhum país com esse nome.',
    clear: 'Limpar a escolha',
    close: 'Fechar',
  },
  /**
   * Former states (ISO 3166-3), which Intl.DisplayNames does not name. Current countries are
   * named by Intl.DisplayNames, never here.
   */
  formerCountries: {
    AIDJ: 'Território Francês dos Afares e Issas',
    ANHH: 'Antilhas Holandesas',
    BQAQ: 'Território Antártico Britânico',
    BUMM: 'Birmânia',
    BYAA: 'República Socialista Soviética da Bielorrússia',
    CSHH: 'Tchecoslováquia',
    CSXX: 'Sérvia e Montenegro',
    CTKI: 'Ilhas Canton e Enderbury',
    DDDE: 'Alemanha Oriental',
    DYBJ: 'Daomé',
    FQHH: 'Terras Austrais e Antárticas Francesas',
    FXFR: 'França Metropolitana',
    GEHH: 'Ilhas Gilbert e Ellice',
    HVBF: 'Alto Volta',
    JTUM: 'Atol Johnston',
    MIUM: 'Ilhas Midway',
    NHVU: 'Novas Hébridas',
    NQAQ: 'Terra da Rainha Maud',
    NTHH: 'Zona Neutra entre Arábia Saudita e Iraque',
    PCHH: 'Território Fiduciário das Ilhas do Pacífico',
    PUUM: 'Ilhas Menores do Pacífico dos Estados Unidos',
    PZPA: 'Zona do Canal do Panamá',
    RHZW: 'Rodésia do Sul',
    SKIN: 'Sikkim',
    SUHH: 'União Soviética',
    TPTL: 'Timor-Leste (antes de 2002)',
    VDVN: 'Vietnã do Norte',
    WKUM: 'Ilha Wake',
    YDYE: 'Iêmen do Sul',
    YUCS: 'Iugoslávia',
    ZRCD: 'Zaire',
  },
  regions,
  occupationGroups,
  occupations,
  studyFieldGroups,
  studyFields,
} as const;
