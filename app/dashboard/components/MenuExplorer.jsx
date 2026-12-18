'use client';

import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import GestionCartographieCameroun from './GestionCartographieCameroun';

const SUPER_ADMIN_EMAIL = 'stephs7352@gmail.com';

const LIENS_PAR_DEFAUT = {
  facebook: 'https://www.facebook.com',
  tiktok: 'https://www.tiktok.com',
  youtube: 'https://www.youtube.com',
  instagram: 'https://instagram.com',
  whatsapp: '+237600000000',
  telephone: '+237600000000'
};

export default function MenuExplorer({ entrepriseId = '4TS-290136', modeClientScan = false }) {
  const [banniereIndex, setBanniereIndex] = useState(0);
  const [moduleSelectionne, setModuleSelectionne] = useState(null);
  const [modalAnnonceOuvert, setModalAnnonceOuvert] = useState(false);
  const [annonceEnEdition, setAnnonceEnEdition] = useState(null);
  const [menuOptionsAnnonceOuvert, setMenuOptionsAnnonceOuvert] = useState(false);
  const [enregistrementEnCours, setEnregistrementEnCours] = useState(false);
  const [suppressionEnCours, setSuppressionEnCours] = useState(false);
  const [modalCguOuvert, setModalCguOuvert] = useState(false);
  const [modalAdminReseauxOuvert, setModalAdminReseauxOuvert] = useState(false);
  const [modalChatbotOuvert, setModalChatbotOuvert] = useState(false);
  const [estEnPause, setEstEnPause] = useState(false);

  // --- ÉTATS POUR LA JOLIE MODALE DE NOTIFICATION ET CONFIRMATION ---
  const [modalAlerteMessage, setModalAlerteMessage] = useState(null);
  const [modalConfirmationSuppression, setModalConfirmationSuppression] = useState(null);

  // --- ÉTATS POUR LE GLISSER / SWIPE DES ANNONCES ---
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);

  // --- ÉTATS POUR LE CENTRE CADEAUX & ASTUCES (NAVIGATION PAR PAGES INTERNES) ---
  const [modeChat, setModeChat] = useState('ACCUEIL');
  const [etapeSondage, setEtapeSondage] = useState(0);
  const [resultatsSondage, setResultatsSondage] = useState({});
  const [etapeDivertissement, setEtapeDivertissement] = useState(0);
  const [resultatsDivertissement, setResultatsDivertissement] = useState({});
  const [categorieAstuceActive, setCategorieAstuceActive] = useState(null);

  const categoriesAstuces = {
    voyage: {
      titre: '✈️ Voyage & Aventures',
      liste: [
        // Préparation et organisation
        { titre: '1. Numérisez vos documents', texte: 'Envoyez-vous par e-mail (et sauvegardez dans le cloud) une copie de votre passeport, visa, assurance voyage et billets d’avion.' },
        { titre: '2. Ayez toujours une photo de votre valise', texte: 'Prenez votre bagage en soute en photo avant l’enregistrement pour faciliter sa description en cas de perte.' },
        { titre: '3. Téléchargez des cartes hors ligne', texte: 'Avant de partir, enregistrez les zones visitées sur Google Maps ou Maps.me pour vous orienter sans connexion.' },
        { titre: '4. Utilisez un VPN', texte: 'Protégez vos données bancaires et personnelles lorsque vous vous connectez au Wi-Fi public des hôtels, cafés ou aéroports.' },
        { titre: '5. Prévenez votre banque', texte: 'Signalez vos dates et destinations de voyage pour éviter que votre carte ne soit bloquée pour suspicion de fraude.' },
        { titre: '6. Notez votre adresse de séjour', texte: 'Gardez l’adresse de votre hébergement en caractères locaux sur votre téléphone pour la montrer facilement aux chauffeurs de taxi.' },
        { titre: '7. Prévoyez une eSIM locale', texte: 'Achetez une eSIM de données avant le départ pour avoir Internet dès l’atterrissage sans payer de frais d’itinérance.' },
        { titre: '8. Emportez une copie de vos ordonnances', texte: 'Si vous prenez des médicaments, gardez-les dans leur boîte d’origine avec la prescription (idéalement traduite en anglais).' },
        { titre: '9. Enregistrez vos numéros d’urgence', texte: 'Notez les numéros de la police locale, des secours et de votre ambassade ou consulat dans vos contacts.' },
        { titre: '10. Faites une capture d’écran de vos réservations', texte: 'Codes QR, billets de train et adresses d’hôtels doivent être accessibles même sans réseau.' },

        // Bagages et équipement
        { titre: '11. Roulez vos vêtements', texte: 'Cette technique permet de gagner de la place dans la valise ou le sac à dos et limite les faux plis.' },
        { titre: '12. Utilisez des cubes de rangement', texte: 'Ils permettent d’organiser vos affaires par catégorie et de ne pas tout déballer à chaque étape.' },
        { titre: '13. Gardez une tenue complète en bagage cabine', texte: 'Si votre valise en soute est retardée, vous aurez au moins des sous-vêtements et un vêtement de rechange.' },
        { titre: '14. Emportez une serviette en microfibre', texte: 'Elle prend très peu de place, pèse quelques grammes et sèche en un temps record.' },
        { titre: '15. Glissez un sac en toile pliable (tote bag)', texte: 'Pratique pour faire des courses, aller à la plage ou transporter des souvenirs au retour.' },
        { titre: '16. Prenez une multiprise compacte', texte: 'Avec un seul adaptateur universel, vous pourrez recharger tous vos appareils simultanément.' },
        { titre: '17. N’oubliez pas une batterie externe', texte: 'Indispensable pour les longues journées d’exploration, les randonnées ou les trajets en bus.' },
        { titre: '18. Protégez vos liquides', texte: 'Glissez un petit morceau de film plastique sous le bouchon de vos flacons avant de les visser pour éviter les fuites.' },
        { titre: '19. Portez vos vêtements les plus lourds dans l’avion', texte: 'Mettez vos chaussures de randonnée et votre grosse veste sur vous pour alléger votre sac.' },
        { titre: '20. Prenez des bouchons d’oreilles et un masque', texte: 'Essentiels pour dormir dans un avion, un train de nuit ou un dortoir d’auberge de jeunesse.' },
        { titre: '21. Ajoutez un petit cadenas à code', texte: 'Utile pour sécuriser les casiers en auberge ou les fermetures éclair de votre sac dans les transports bondés.' },
        { titre: '22. Emportez une gourde filtrante', texte: 'Elle vous fait économiser l’achat de bouteilles en plastique et vous permet de boire en sécurité presque partout.' },
        { titre: '23. Pensez au ruban adhésif (type Duct Tape)', texte: 'Enroulez-en quelques tours autour d’une gourde ou d’un briquet pour réparer un sac, une chaussure ou une tente.' },
        { titre: '24. Glissez des sacs zippés hermétiques', texte: 'Parfaits pour isoler des maillots humides, protéger votre téléphone de la pluie ou ranger des câbles.' },
        { titre: '25. Prenez une lampe frontale', texte: 'Bien plus pratique que le flash du téléphone pour marcher la nuit, lire ou monter une tente les mains libres.' },

        // Santé, hygiène et sécurité
        { titre: '26. Séparez votre argent', texte: 'Ne mettez jamais toutes vos cartes et votre liquide au même endroit ; répartissez-les entre votre portefeuille, votre sac et un pochon caché.' },
        { titre: '27. Utilisez un faux portefeuille', texte: 'Dans les zones sensibles, gardez un vieux portefeuille avec quelques petits billets et une carte périmée pour limiter les pertes en cas de vol.' },
        { titre: '28. Préparez une mini-trousse de secours', texte: 'Pansements anti-ampoules, désinfectant, paracétamol, antidiarrhéique et pince à épiler suffisent souvent.' },
        { titre: '29. Emportez des lingettes biodégradables', texte: 'Très utiles après une longue journée de marche ou un trajet sans accès à une douche.' },
        { titre: '30. Restez hydraté en altitude et en vol', texte: 'L’air sec des cabines d’avion et de la montagne fatigue vite ; buvez régulièrement de l’eau.' },
        { titre: '31. Méfiez-vous des glaçons et crudités', texte: 'Dans les destinations où l’eau du robinet n’est pas potable, évitez les glaçons et les légumes lavés à l’eau locale.' },
        { titre: '32. Choisissez les stands de rue fréquentés', texte: 'Si de nombreux locaux font la queue devant un stand de street food, les produits sont généralement frais et bien cuits.' },

        // Transports et déplacements
        { titre: '33. Utilisez les applications de VTC locales', texte: 'Elles évitent les négociations de prix et les arnaques au compteur (Uber, Grab, Bolt, InDrive selon le pays).' },
        { titre: '34. Réservez les premiers vols du matin', texte: 'Ils sont statistiquement moins sujets aux retards et aux turbulences.' },
        { titre: '35. Mangez avant les longs trajets en bus', texte: 'Les arrêts sur la route sont parfois très courts, chers ou peu appétissants.' },
        { titre: '36. Asseyez-vous près des ailes en avion', texte: 'C’est l’endroit où l’on ressent le moins les turbulences.' },
        { titre: '37. Prenez un paréo ou un grand foulard', texte: 'Il sert de couverture dans l’avion climatisé, de serviette de plage ou de tenue pour visiter des lieux religieux.' },
        { titre: '38. Vérifiez le temps de trajet avant de réserver un aéroport secondaire', texte: 'Un billet moins cher peut vite coûter plus cher en navette et en temps.' },

        // Budget et économies
        { titre: '39. Voyagez en saison intermédiaire', texte: 'Vous profiterez d’une météo agréable, de moins de foule et de tarifs nettement plus bas.' },
        { titre: '40. Retirez toujours en monnaie locale', texte: 'Aux distributeurs, refusez la conversion automatique dans votre devise pour éviter des taux de change désavantageux.' },
        { titre: '41. Cherchez les jours gratuits des musées', texte: 'De nombreux monuments et musées offrent l’entrée libre certains jours ou certaines heures.' },
        { titre: '42. Logez-vous avec une cuisine', texte: 'Préparer au moins votre petit-déjeuner et un repas par jour réduit considérablement le budget nourriture.' },
        { titre: '43. Éloignez-vous de quelques rues des places touristiques', texte: 'Les restaurants y sont souvent deux fois moins chers et bien plus authentiques.' },
        { titre: '44. Partez en train ou bus de nuit', texte: 'Vous économisez à la fois une nuit d’hôtel et du temps de transport en journée.' },

        // Aventure, exploration et culture
        { titre: '45. Apprenez 5 mots dans la langue locale', texte: 'Bonjour, merci, s’il vous plaît, au revoir et combien ouvrent beaucoup de portes et attirent la sympathie.' },
        { titre: '46. Levez-vous tôt pour les lieux iconiques', texte: 'Arriver à l’ouverture permet de profiter de la meilleure lumière et d’éviter la foule.' },
        { titre: '47. Perdez-vous volontairement', texte: 'Une fois les sites principaux visités, marchez sans itinéraire dans les quartiers résidentiels pour sentir le rythme réel de la ville.' },
        { titre: '48. Demandez conseil aux locaux', texte: 'Le personnel de votre hébergement ou un commerçant vous donnera de meilleures adresses que les guides classiques.' },
        { titre: '49. Respectez le « Leave No Trace »', texte: 'En nature, ne laissez aucun déchet derrière vous, restez sur les sentiers balisés et respectez la faune locale.' },
        { titre: '50. Prévoyez des jours « sans programme »', texte: 'Garder de la marge dans votre itinéraire permet de vous reposer ou de saisir les imprévus qui font les meilleurs souvenirs.' }
      ]
    },
    sante: {
      titre: '🩺 Santé & Bien-être',
      liste: [
        // Sommeil et récupération (1–10)
        { titre: '1. Couchez-vous et levez-vous à heures fixes', texte: 'Couchez-vous et levez-vous à heures fixes, même le week-end, pour stabiliser votre horloge biologique.' },
        { titre: '2. Exposez-vous à la lumière naturelle dès le matin', texte: 'Exposez-vous à la lumière naturelle dès le matin (10 à 15 minutes) pour réguler la mélatonine et le cortisol.' },
        { titre: '3. Coupez les écrans avant de dormir', texte: 'Coupez les écrans 45 à 60 minutes avant de dormir ou activez un filtre lumière bleue.' },
        { titre: '4. Gardez la chambre fraîche', texte: 'Gardez la chambre fraîche (idéalement autour de 17–19 °C si votre climat le permet).' },
        { titre: '5. Limitez la caféine après midi', texte: 'Limitez la caféine après midi (ou au moins 8 heures avant le coucher).' },
        { titre: '6. Évitez les repas lourds ou alcoolisés tard le soir', texte: 'Évitez les repas très lourds ou alcoolisés tard le soir.' },
        { titre: '7. Faites des micro-siestes', texte: 'Faites des micro-siestes de 15 à 20 minutes maximum en début d’après-midi.' },
        { titre: '8. Notez vos tâches du lendemain sur papier', texte: 'Notez vos tâches du lendemain sur papier avant de dormir pour vider votre charge mentale.' },
        { titre: '9. Pratiquez un rituel de transition', texte: 'Pratiquez un rituel de transition (douche tiède, lecture, tisane) pour signaler la fin de la journée.' },
        { titre: '10. Réservez la chambre au sommeil et à l’intimité', texte: 'Utilisez la chambre uniquement pour dormir et l’intimité afin de renforcer le réflexe de sommeil.' },

        // Nutrition et hydratation (11–25)
        { titre: '11. Commencez la journée par un grand verre d’eau', texte: 'Commencez la journée par un grand verre d’eau pour réhydrater l’organisme.' },
        { titre: '12. Gardez une gourde à portée de main', texte: 'Gardez une gourde à portée de main et buvez par petites gorgées tout au long de la journée.' },
        { titre: '13. Ajoutez des protéines à chaque repas', texte: 'Ajoutez une source de protéines à chaque repas pour la satiété et le maintien musculaire.' },
        { titre: '14. Remplissez la moitié de votre assiette de légumes', texte: 'Remplissez la moitié de votre assiette de légumes (variés en couleurs pour les fibres et micronutriments).' },
        { titre: '15. Privilégiez les aliments bruts', texte: 'Privilégiez les aliments bruts ou peu transformés la majorité du temps.' },
        { titre: '16. Mangez lentement', texte: 'Mangez lentement et posez vos couverts entre deux bouchées pour mieux percevoir la satiété.' },
        { titre: '17. Intégrez des oméga-3', texte: 'Intégrez des oméga-3 (poissons gras, graines de lin, noix) pour le cerveau et l’inflammation.' },
        { titre: '18. Appliquez la règle 80/20', texte: 'Ne diabolisez aucun aliment : la règle 80/20 évite les craquages et la culpabilité.' },
        { titre: '19. Limitez les boissons sucrées', texte: 'Limitez les boissons sucrées, souvent responsables de pics glycémiques sans effet coupe-faim.' },
        { titre: '20. Préparez vos collations à l’avance', texte: 'Préparez vos collations à l’avance (fruits, oléagineux, yaourt nature) pour éviter les choix impulsifs.' },
        { titre: '21. Consommez des fibres variées', texte: 'Consommez des fibres solubles et insolubles pour soutenir le microbiote intestinal.' },
        { titre: '22. Assaisonnez avec des épices et herbes', texte: 'Assaisonnez avec des épices et herbes (curcuma, gingembre, ail, basilic) pour réduire l’excès de sel.' },
        { titre: '23. Vérifiez les sucres cachés', texte: 'Vérifiez la teneur en sucres cachés dans les sauces, pains et céréales.' },
        { titre: '24. Hydratez-vous davantage selon le contexte', texte: 'Hydratez-vous davantage en cas de chaleur, d’effort physique ou de climatisation/altitude.' },
        { titre: '25. Faites vos courses avec une liste et sans faim', texte: 'Évitez de faire vos courses le ventre vide avec une liste précise.' },

        // Mouvement et activité physique (26–35)
        { titre: '26. Visez la régularité avant l’intensité', texte: 'Visez la régularité avant l’intensité : 20–30 minutes valent mieux qu’une séance unique épuisante.' },
        { titre: '27. Marchez après les repas', texte: 'Marchez après les repas (10–15 minutes) pour faciliter la digestion et la glycémie.' },
        { titre: '28. Faites des pauses debout', texte: 'Faites des pauses debout toutes les 45–60 minutes si vous travaillez assis.' },
        { titre: '29. Intégrez du renforcement musculaire', texte: 'Intégrez du renforcement musculaire 2 à 3 fois par semaine (poids du corps, élastiques, charges).' },
        { titre: '30. Travaillez votre mobilité articulaire', texte: 'Travaillez votre mobilité articulaire (hanches, colonne, épaules) quelques minutes par jour.' },
        { titre: '31. Prenez les escaliers', texte: 'Prenez les escaliers quand c’est raisonnable.' },
        { titre: '32. Échauffez-vous et étirez-vous à bon escient', texte: 'Échauffez-vous dynamiquement avant l’effort et étirez-vous doucement ensuite.' },
        { titre: '33. Variez les formats d’activité', texte: 'Variez les formats (marche rapide, course, vélo, natation, sport collectif) pour éviter la lassitude.' },
        { titre: '34. Soignez votre posture', texte: 'Soignez votre posture : écrans à hauteur des yeux, épaules relâchées, pieds ancrés.' },
        { titre: '35. Planifiez vos séances dans votre agenda', texte: 'Planifiez vos séances comme des rendez-vous dans votre agenda.' },

        // Gestion du stress et santé mentale (36–45)
        { titre: '36. Pratiquez la respiration lente', texte: 'Pratiquez la respiration lente (ex. cohérence cardiaque ou expiration plus longue que l’inspiration).' },
        { titre: '37. Utilisez la règle des 5 minutes', texte: 'Utilisez la règle des 5 minutes pour démarrer une tâche difficile et briser la procrastination.' },
        { titre: '38. Définissez des limites claires', texte: 'Définissez des limites claires entre travail, messageries et temps personnel.' },
        { titre: '39. Faites un tri numérique régulier', texte: 'Faites un tri numérique régulier (notifications désactivées, fils anxiogènes coupés).' },
        { titre: '40. Tenez un journal de gratitude', texte: 'Tenez un journal de gratitude (3 points précis par jour) pour rééduquer l’attention.' },
        { titre: '41. Nommez vos émotions', texte: 'Nommez vos émotions (« je ressens de la frustration ») pour réduire leur intensité.' },
        { titre: '42. Accordez-vous des pauses sans écran', texte: 'Accordez-vous des pauses sans écran (regarder au loin, s’asseoir dehors).' },
        { titre: '43. Acceptez l’imperfection', texte: 'Acceptez l’imperfection : « fait » est souvent supérieur à « parfait » sur les tâches courantes.' },
        { titre: '44. Pratiquez l’ancrage sensoriel', texte: 'Pratiquez l’ancrage sensoriel (5-4-3-2-1) lors des pics d’anxiété.' },
        { titre: '45. Demandez de l’aide tôt', texte: 'Demandez de l’aide tôt (proches, pairs ou professionnels) quand la charge devient chronique.' },

        // Prévention médicale et hygiène (46–55)
        { titre: '46. Tenez à jour bilans et vaccinations', texte: 'Tenez à jour vos bilans et vaccinations selon votre âge et vos voyages.' },
        { titre: '47. Surveillez vos paramètres de base', texte: 'Surveillez votre tension artérielle et vos paramètres de base si vous avez des antécédents.' },
        { titre: '48. Lavez-vous les mains au savon', texte: 'Lavez-vous les mains au savon avant de manger et après les transports.' },
        { titre: '49. Soignez votre hygiène bucco-dentaire', texte: 'Soignez votre hygiène bucco-dentaire (brossage 2 fois/jour, fil ou brossettes, contrôles réguliers).' },
        { titre: '50. Protégez votre peau du soleil', texte: 'Protégez votre peau du soleil (ombre, vêtements, crème adaptée) même par temps couvert.' },
        { titre: '51. Évitez l’automédication prolongée', texte: 'Évitez l’automédication prolongée et respectez les posologies.' },
        { titre: '52. Écoutez les signaux d’alerte', texte: 'Écoutez les signaux d’alerte (douleur thoracique, essoufflement inhabituel, fièvre persistante) et consultez vite.' },
        { titre: '53. Aérez vos pièces quotidiennement', texte: 'Aérez vos pièces quotidiennement pour renouveler l’air intérieur.' },
        { titre: '54. Portez des chaussures adaptées', texte: 'Portez des chaussures adaptées à votre morphologie et à l’activité.' },
        { titre: '55. Gardez une trousse de base', texte: 'Gardez une trousse de base (pansements, antiseptique, thermomètre, traitements personnels).' },

        // Énergie, focus et cognition (56–65)
        { titre: '56. Travaillez par blocs', texte: 'Travaillez par blocs (ex. 50 min focus / 10 min pause) plutôt que en multitâche.' },
        { titre: '57. Priorisez les décisions clés tôt', texte: 'Traitez la décision la plus importante quand votre énergie mentale est au plus haut.' },
        { titre: '58. Réduisez les frictions', texte: 'Réduisez les frictions (préparer ses affaires la veille, automatiser les petits choix).' },
        { titre: '59. Faites de vraies pauses', texte: 'Faites de vraies pauses : évitez de « reposer » votre cerveau avec un flux vidéo rapide.' },
        { titre: '60. Lisez des textes longs', texte: 'Lisez des textes longs pour soutenir la concentration profonde.' },
        { titre: '61. Apprenez quelque chose de nouveau', texte: 'Apprenez quelque chose de nouveau (langue, instrument, compétence technique) pour stimuler la plasticité.' },
        { titre: '62. Évitez le sucre rapide en cas de coup de barre', texte: 'Évitez le sucre rapide en cas de coup de barre : préférez eau + marche + collation protéinée.' },
        { titre: '63. Structurez vos réunions', texte: 'Structurez vos réunions avec un objectif clair et une fin prévue.' },
        { titre: '64. Utilisez des checklists', texte: 'Utilisez des checklists pour libérer la mémoire de travail.' },
        { titre: '65. Déconnectez le soir', texte: 'Déconnectez le soir pour permettre la consolidation mémorielle.' },

        // Relations, environnement et quotidien (66–75)
        { titre: '66. Cultivez des liens réguliers', texte: 'Cultivez des liens réguliers (un appel court vaut souvent mieux qu’un long silence).' },
        { titre: '67. Pratiquez l’écoute active', texte: 'Pratiquez l’écoute active sans préparer votre réponse pendant que l’autre parle.' },
        { titre: '68. Entourez-vous d’habitudes visibles', texte: 'Entourez-vous d’habitudes visibles : placez ce que vous voulez faire au premier plan.' },
        { titre: '69. Désencombrez un petit espace par semaine', texte: 'Désencombrez un petit espace par semaine pour alléger l’environnement visuel.' },
        { titre: '70. Passez du temps en nature', texte: 'Passez du temps en nature (parc, forêt, bord de l’eau) pour abaisser la tension mentale.' },
        { titre: '71. Réduisez le bruit de fond', texte: 'Réduisez le bruit de fond quand vous avez besoin de calme.' },
        { titre: '72. Apprenez à dire « non » poliment', texte: 'Apprenez à dire « non » poliment aux engagements qui épuisent vos priorités.' },
        { titre: '73. Célébrez les petites victoires', texte: 'Célébrez les petites victoires pour entretenir la motivation sur le long terme.' },
        { titre: '74. Adoptez une hygiène financière simple', texte: 'Adoptez une hygiène financière simple : le stress lié à l’argent pèse directement sur la santé.' },
        { titre: '75. Gardez un espace de jeu ou d’humour', texte: 'Gardez un espace de jeu ou d’humour dans votre semaine.' },

        // Longévité, récupération et équilibre (76–90)
        { titre: '76. Priorisez masse musculaire et VO2 max', texte: 'Priorisez la masse musculaire et la VO2 max : deux piliers majeurs de la vitalité à long terme.' },
        { titre: '77. Évitez le tabac et limitez l’alcool', texte: 'Évitez le tabac et limitez l’alcool au maximum.' },
        { titre: '78. Variez les températures avec prudence', texte: 'Variez vos températures avec prudence (douche fraîche courte, sauna si toléré) pour la récupération.' },
        { titre: '79. Prévoyez des semaines plus légères (deload)', texte: 'Prévoyez des semaines plus légères (deload) après des périodes intenses.' },
        { titre: '80. Vérifiez vue et audition périodiquement', texte: 'Vérifiez votre vue et votre audition périodiquement (la fatigue sensorielle épuise).' },
        { titre: '81. Maintenez un rythme digestif régulier', texte: 'Maintenez un rythme digestif régulier grâce aux fibres, à l’eau et au mouvement.' },
        { titre: '82. Évitez les comparaisons en ligne', texte: 'Évitez de comparer votre quotidien aux moments forts mis en scène en ligne.' },
        { titre: '83. Réduisez les écrans dans le lit', texte: 'Réduisez l’exposition aux écrans dans le lit pour préserver la qualité du sommeil paradoxal.' },
        { titre: '84. Marchez pieds nus en sécurité à l’occasion', texte: 'Pratiquez la marche pieds nus en sécurité sur des surfaces propres/naturelles de temps en temps.' },
        { titre: '85. Soignez vos transitions', texte: 'Soignez vos transitions (5 minutes dans la voiture ou sur un banc avant de rentrer chez soi).' },
        { titre: '86. Planifiez vos repas de la semaine', texte: 'Planifiez vos repas de la semaine pour limiter le gaspillage et l’improvisation.' },
        { titre: '87. Surveillez votre respiration sous tension', texte: 'Faites attention à votre respiration en conduisant ou face aux imprévus.' },
        { titre: '88. Utilisez des rappels doux', texte: 'Utilisez des rappels doux pour vous lever, boire ou étirer le dos.' },
        { titre: '89. Tenez un carnet de suivi sur 2 semaines', texte: 'Gardez un carnet de symptômes ou d’énergie sur 2 semaines pour repérer ce qui vous aide vraiment.' },
        { titre: '90. Privilégiez la qualité des relations', texte: 'Privilégiez la qualité des relations plutôt que la quantité.' },

        // Micro-habitudes durables (91–100)
        { titre: '91. Faites 10 squats pendant l’attente', texte: 'Faites 10 squats en attendant que l’eau chauffe ou que le café coule.' },
        { titre: '92. Étirez mollets et dos contre un mur', texte: 'Étirez les mollets et le dos contre un mur pendant 1 minute.' },
        { titre: '93. Remplacez un scroll matinal', texte: 'Remplacez un scroll matinal par 2 pages de lecture ou un étirement.' },
        { titre: '94. Mâchez bien chaque bouchée', texte: 'Mâchez bien chaque bouchée (viser une texture souple avant d’avaler).' },
        { titre: '95. Gardez un en-cas sain dans votre sac', texte: 'Gardez une pomme ou des fruits secs dans votre sac pour les imprévus.' },
        { titre: '96. Faites une revue hebdomadaire le dimanche', texte: 'Faites une revue hebdomadaire de 10 minutes le dimanche pour ajuster sommeil, sport et agenda.' },
        { titre: '97. Profitez de la lumière du jour à midi', texte: 'Exposez-vous à la lumière du jour lors de vos pauses déjeuner.' },
        { titre: '98. Évitez de travailler allongé', texte: 'Évitez de travailler allongé sur le canapé ou le lit.' },
        { titre: '99. Accordez-vous un vrai jour de repos', texte: 'Accordez-vous un vrai jour de repos sans culpabilité.' },
        { titre: '100. Testez une seule astuce à la fois', texte: 'Choisissez une seule astuce à tester cette semaine : la constance bat toujours l’empilement de règles. (Note : conseils d’ordre général, ne remplacent pas un avis médical personnalisé.)' }
      ]
    },
    beaute: {
      titre: '💄 Beauté & Soins',
      liste: [
        { titre: '1. Hydratation cutanée', texte: 'Appliquez votre crème hydratante juste après la douche.' },
        { titre: '2. Démaquillage', texte: 'Ne vous couchez jamais sans vous être démaquillé(e).' }
      ]
    },
    entretien: {
      titre: '🧹 Entretien & Maison',
      liste: [
        { titre: '1. Vinaigre blanc', texte: 'Idéal pour détartrer et nettoyer écologiquement.' },
        { titre: '2. Aération', texte: 'Ouvrez vos fenêtres 10 minutes chaque matin.' }
      ]
    },
    entrepreneuriat: {
      titre: '💼 Entrepreneuriat & Business',
      liste: [
        { titre: '1. Valider son MVP', texte: 'Testez une offre pilote avant d’investir massivement.' },
        { titre: '2. Séparer les comptes', texte: 'Ne mélangez jamais finances persos et pros.' }
      ]
    },
    cuisine: {
      titre: '🍲 Cuisine & Gastronomie',
      liste: [
        // 1–100 : Mise en place, cuisson, saveurs, végétaux, protéines, pâtisserie, batch, dressage, équipement, exploration
        { titre: '1. Mise en place', texte: 'Préparez tous vos ingrédients avant de cuisiner.' },
        { titre: '2. Assaisonnement', texte: 'Salez par petites touches en goûtant régulièrement.' },
        { titre: '3. Lire la recette en entier', texte: 'Lisez la recette en entier avant de commencer.' },
        { titre: '4. Plan de travail dégagé', texte: 'Gardez un plan de travail dégagé et un bol « déchets » à portée.' },
        { titre: '5. Planche stable', texte: 'Utilisez un torchon humide sous la planche à découper pour la stabiliser.' },
        { titre: '6. Lames affûtées', texte: 'Gardez vos couteaux bien aiguisés : un couteau émoussé est plus dangereux.' },
        { titre: '7. Découpe uniforme', texte: 'Adaptez la taille de découpe pour une cuisson uniforme.' },
        { titre: '8. Préchauffage', texte: 'Préchauffez vos plaques et poêles avant de saisir.' },
        { titre: '9. Séchage avant saisie', texte: 'Essuyez les viandes/poissons avant saisie pour obtenir une belle coloration.' },
        { titre: '10. Poêle non surchargée', texte: 'Ne surchargez pas la poêle : la vapeur empêche de griller.' },
        { titre: '11. Repos des viandes', texte: 'Laissez reposer les viandes quelques minutes avant de trancher.' },
        { titre: '12. Quatre piliers', texte: 'Maîtrisez sel, acide, gras et chaleur.' },
        { titre: '13. Sel étagé', texte: 'Salez par étapes (en cuisson et en finition) plutôt qu’en bloc à la fin.' },
        { titre: '14. Thermomètre de cuisson', texte: 'Utilisez un thermomètre de cuisson pour viandes, volailles et pâtisserie.' },
        { titre: '15. Caramélisation patiente', texte: 'Évitez de remuer constamment ce que vous voulez faire caraméliser.' },
        { titre: '16. Déglacage', texte: 'Déglacez les sucs avec un peu d’eau, bouillon, vin ou vinaigre pour la sauce.' },
        { titre: '17. Choc thermique', texte: 'Blanchissez puis refroidissez pour garder des légumes verts vifs.' },
        { titre: '18. Eau de cuisson des pâtes', texte: 'Cuisez les pâtes dans un grand volume d’eau salée et gardez un peu d’eau de cuisson.' },
        { titre: '19. Aromates doux', texte: 'Faites revenir oignon, ail et épices à feu doux pour ne pas les brûler.' },
        { titre: '20. Couvrir ou découvrir', texte: 'Couvrez pour attendrir, découvrez pour réduire et concentrer les saveurs.' },
        { titre: '21. Goûter avant de servir', texte: 'Goûtez avant de servir : ajustez sel, acidité ou piquant.' },
        { titre: '22. Torréfaction des épices', texte: 'Torréfiez les épices entières à sec avant de les moudre ou infuser.' },
        { titre: '23. Ail en fin de cuisson', texte: 'Ajoutez l’ail en fin de cuisson pour éviter l’amertume.' },
        { titre: '24. Touche acide finale', texte: 'Utilisez le citron ou le vinaigre en touche finale pour réveiller un plat riche.' },
        { titre: '25. Équilibre du gras', texte: 'Équilibrez le gras avec de l’herbe fraîche, du croquant ou de l’acidité.' },
        { titre: '26. Bouillons maison', texte: 'Faites des bouillons maison (os, parures de légumes) et congelez-les en bacs.' },
        { titre: '27. Exploiter l’umami', texte: 'Utilisez champignons, tomate concentrée, sauce soja ou fromages affinés.' },
        { titre: '28. Émulsionner les vinaigrettes', texte: 'Émulsionnez avec moutarde, jaune d’œuf ou fouet pour la tenue.' },
        { titre: '29. Huiles infusées sûres', texte: 'Infusez les huiles avec prudence et conservez-les au frais.' },
        { titre: '30. Réduction maîtrisée', texte: 'Réduisez les sauces à feu moyen pour éviter qu’elles n’accrochent.' },
        { titre: '31. Beurre froid ou huile hors du feu', texte: 'Terminez par une noix de beurre froid ou un filet d’huile d’olive hors du feu.' },
        { titre: '32. Rinçage du riz', texte: 'Rincez le riz jusqu’à eau claire pour éviter qu’il ne colle (sauf risotto).' },
        { titre: '33. Trempage des légumineuses', texte: 'Faites tremper les légumineuses sèches pour réduire temps de cuisson et inconfort.' },
        { titre: '34. Sel sur haricots secs', texte: 'Ajoutez le sel en fin de cuisson des haricots secs si la peau reste ferme.' },
        { titre: '35. Rôtissage vif', texte: 'Rôtissez les légumes au four à température vive avec un peu d’huile et d’espace.' },
        { titre: '36. Conservation des herbes', texte: 'Conservez les herbes fraîches comme un bouquet dans l’eau ou enveloppées humides.' },
        { titre: '37. Tiges savoureuses', texte: 'Utilisez les tiges (persil, coriandre, brocoli) dans les soupes et sautés.' },
        { titre: '38. Jeu des textures', texte: 'Variez les textures (purée, rôti, cru, mariné) dans une même assiette.' },
        { titre: '39. Épluchures saines', texte: 'Ne jetez pas les épluchures saines : chips, bouillons ou pesto maison.' },
        { titre: '40. Pickles express', texte: 'Faites des pickles rapides (vinaigre, eau, sel, sucre, aromates) en 30 minutes.' },
        { titre: '41. Féculents refroidis', texte: 'Laissez refroidir les féculents si vous voulez un amidon résistant (salades).' },
        { titre: '42. Température ambiante des viandes', texte: 'Sortez les pièces du réfrigérateur 15–30 minutes avant cuisson.' },
        { titre: '43. Œufs à température', texte: 'Sortez les œufs pour la pâtisserie afin qu’ils émulsionnent mieux.' },
        { titre: '44. Pochage frémissant', texte: 'Pochez les œufs dans une eau frémissante (pas bouillante) avec un soupçon de vinaigre.' },
        { titre: '45. Quadrillage de la peau', texte: 'Quadrillez la peau du canard ou du poisson pour un rendu croustillant.' },
        { titre: '46. Salage du poisson', texte: 'Salez les poissons juste avant cuisson pour éviter de les dessécher.' },
        { titre: '47. Marinade acide modérée', texte: 'Utilisez une marinade acide modérée (sinon elle « cuit » et durcit la fibre).' },
        { titre: '48. Hachés homogènes', texte: 'Faites des boulettes/hachés homogènes sans trop pétrir la viande.' },
        { titre: '49. Graisses propres', texte: 'Récupérez les graisses de cuisson propres pour les pommes de terre.' },
        { titre: '50. Chaîne du froid', texte: 'Respectez la chaîne du froid et décongelez au réfrigérateur.' },
        { titre: '51. Antiadhésif ciblé', texte: 'Utilisez des poêles antiadhésives uniquement pour les œufs, crêpes ou poissons fragiles.' },
        { titre: '52. Pesée au gramme', texte: 'Pesez au gramme près en pâtisserie : la précision fait la texture.' },
        { titre: '53. Tamisage', texte: 'Tamisez les poudres pour éviter les grumeaux et aérer.' },
        { titre: '54. Pâte ménagée', texte: 'Ne travaillez pas trop la pâte à tarte ou à biscuit (sinon elle devient dure).' },
        { titre: '55. Repos des pâtons', texte: 'Respectez le repos des pâtons pour détendre le gluten.' },
        { titre: '56. Support préchauffé', texte: 'Utilisez une pierre ou plaque préchauffée pour le pain.' },
        { titre: '57. Surveillance fin de cuisson', texte: 'Surveillez la fin de cuisson : chaque four a ses zones chaudes.' },
        { titre: '58. Refroidissement sur grille', texte: 'Laissez refroidir sur grille pour éviter la condensation sous les gâteaux.' },
        { titre: '59. Équilibre sucré-aromatique', texte: 'Équilibrez le sucre avec une pincée de sel et un arôme naturel.' },
        { titre: '60. Test lame ou pic', texte: 'Testez la cuisson avec la lame d’un couteau ou un pic bois.' },
        { titre: '61. Boîte hermétique', texte: 'Conservez les biscuits dans une boîte hermétique une fois froids.' },
        { titre: '62. Bases en double', texte: 'Cuisinez en double les bases (riz, sauces, légumineuses, rôtis).' },
        { titre: '63. Refroidissement rapide', texte: 'Refroidissez vite avant de mettre au réfrigérateur ou congélateur.' },
        { titre: '64. Étiquetage et datage', texte: 'Étiquetez et datez vos contenants congélateur.' },
        { titre: '65. Congélation à plat', texte: 'Aplatissez les sauces/soupes dans des sachets pour congeler et décongeler vite.' },
        { titre: '66. Valorisation des restes', texte: 'Transformez les restes (pain rassis en chapelure/croûtons, légumes en gratin/soupe).' },
        { titre: '67. Principe FIFO', texte: 'Adoptez le principe FIFO (premier entré, premier sorti) dans le frigo.' },
        { titre: '68. Fond de placard', texte: 'Gardez un fond de placard (conserves, pâtes, épices, huiles) pour improviser.' },
        { titre: '69. Planification souple', texte: 'Planifiez 3–4 repas par semaine plutôt que 7 rigides.' },
        { titre: '70. Soirée frigo vide', texte: 'Faites une « soirée frigo vide » chaque semaine.' },
        { titre: '71. Carnet d’ajustements', texte: 'Notez vos recettes réussies avec les ajustements qui ont marché.' },
        { titre: '72. Clean as you go', texte: 'Nettoyez au fur et à mesure de la préparation.' },
        { titre: '73. Planches séparées', texte: 'Séparez les planches (viandes crues vs légumes/pain) pour la sécurité sanitaire.' },
        { titre: '74. Assiettes chaudes', texte: 'Chauffez les assiettes pour les plats chauds.' },
        { titre: '75. Dressage aéré', texte: 'Dressez en nombre impair et gardez de l’espace vide dans l’assiette.' },
        { titre: '76. Bords nets', texte: 'Essuyez les bords avant de servir.' },
        { titre: '77. Portions adaptées', texte: 'Adaptez les portions à l’appétit et au contexte du repas.' },
        { titre: '78. Sauces à part', texte: 'Servez les sauces à part pour les fritures ou salades composées.' },
        { titre: '79. Accords boissons', texte: 'Mariez les boissons (acidité contre gras, fraîcheur contre épices).' },
        { titre: '80. Assaisonnement à table', texte: 'Laissez les convives assaisonner à leur goût sur table.' },
        { titre: '81. Contrôle olfactif', texte: 'Faites confiance à votre nez en cas de doute sur la fraîcheur.' },
        { titre: '82. Ustensiles robustes', texte: 'Choisissez peu d’ustensiles, mais robustes (poêle inox, casserole, couteau chef).' },
        { titre: '83. Pas de choc thermique', texte: 'Évitez les chocs thermiques sur la fonte et la céramique.' },
        { titre: '84. Entretien de la fonte', texte: 'Lavez la fonte à l’eau chaude sans la laisser tremper, séchez et huilez légèrement.' },
        { titre: '85. Éponges renouvelées', texte: 'Remplacez les éponges très régulièrement.' },
        { titre: '86. Points de contact du frigo', texte: 'Désinfectez les joints et poignées de frigo.' },
        { titre: '87. Rangement des couvercles', texte: 'Rangez les couvercles de façon compacte.' },
        { titre: '88. Affûtage périodique', texte: 'Aiguisez ou faites affûter vos lames périodiquement.' },
        { titre: '89. Papier ou tapis cuisson', texte: 'Utilisez du papier cuisson ou tapis réutilisable pour faciliter le nettoyage.' },
        { titre: '90. Contrôle cocotte-minute', texte: 'Vérifiez les joints de cocotte-minute et soupapes.' },
        { titre: '91. Sécurité feu en cuisine', texte: 'Gardez un extincteur ou couvercle adapté à portée en cuisine.' },
        { titre: '92. Recettes mères', texte: 'Maîtrisez une recette mère par famille (vinaigrette, béchamel, bouillon, pâte).' },
        { titre: '93. Exploration mensuelle', texte: 'Testez une épice ou technique étrangère par mois.' },
        { titre: '94. Saisonnalité', texte: 'Respectez la saisonnalité : le produit fait 70 % du travail.' },
        { titre: '95. Fermentation hygiénique', texte: 'Comprenez la fermentation (yaourt, levain, pickles) en respectant l’hygiène.' },
        { titre: '96. Photos et notes d’essai', texte: 'Photographiez vos essais avec notes de cuisson pour progresser.' },
        { titre: '97. Réduction progressive du sucre', texte: 'Réduisez le sucre dans les desserts progressivement pour rééduquer le palais.' },
        { titre: '98. Cuisiner pour d’autres', texte: 'Cuisinez pour d’autres : le retour d’expérience affine le geste.' },
        { titre: '99. Carnet de ratios', texte: 'Gardez un carnet de ratios (eau/riz, farine/liquide, huile/vinaigre).' },
        { titre: '100. Recycler un raté', texte: 'Ne craquez pas sur un raté : recyclez ou servez autrement.' },

        // 101–130 : 30 astuces supplémentaires en cuisine et gastronomie
        { titre: '101. Préparer le geste avec plaisir', texte: 'Prenez plaisir au geste : la cuisine est aussi un rituel apaisant et créatif.' },
        { titre: '102. Contrôler le point de fumée des huiles', texte: 'Choisissez une huile adaptée à la température de cuisson (arachide, tournesol raffiné, avocat pour haute chaleur).' },
        { titre: '103. Écumer les impuretés des bouillons', texte: 'Écumez l’écume en début d’ébullition pour obtenir un bouillon clair et net.' },
        { titre: '104. Zester avant de presser', texte: 'Prélevez toujours le zeste des agrumes avant de les couper et d’en extraire le jus.' },
        { titre: '105. Hacher l’ail avec une pincée de sel', texte: 'Le sel aide à maintenir l’ail en place sur la planche et facilite une pâte fine.' },
        { titre: '106. Éviter de faire bouillir la crème fraîche', texte: 'Incorporez la crème en fin de cuisson à feu doux pour éviter qu’elle ne tranche.' },
        { titre: '107. Dégraisser les sauces froides', texte: 'Passez la sauce au frais quelques minutes pour retirer facilement l’excès de graisse figée en surface.' },
        { titre: '108. Utiliser une râpe microplane', texte: 'Idéale pour gingembre, muscade, ail, parmesan ou zeste sans fibre dure.' },
        { titre: '109. Maintenir le panier vapeur hors de l’eau', texte: 'Vérifiez que l’eau ne touche pas le fond du panier vapeur pour une cuisson vapeur homogène.' },
        { titre: '110. Piquer ou entailler selon l’effet voulu', texte: 'Piquez les fonds de tarte pour éviter qu’ils ne gonflent ; entaillez les pains pour guider la levée.' },
        { titre: '111. Créer un bain-marie doux', texte: 'Utilisez un bain-marie pour fondre le chocolat ou cuire des crèmes sans brûler le fond.' },
        { titre: '112. Tempérer le chocolat', texte: 'Maîtrisez la température du chocolat pour obtenir du brillant et un cassant net.' },
        { titre: '113. Mesurer les liquides à hauteur des yeux', texte: 'Posez le verre doseur à plat et lisez le niveau à hauteur des yeux.' },
        { titre: '114. Préparer des mélanges d’épices maison', texte: 'Assemblez vos propres mélanges (curry, ras el hanout, herbes) sans sel ajouté ni additifs.' },
        { titre: '115. Conserver les noix et graines au frais', texte: 'Le froid ralentit l’oxydation des huiles fragiles des noix, amandes et graines.' },
        { titre: '116. Éviter d’ouvrir le four trop tôt', texte: 'Attendez la majeure partie de la cuisson avant d’ouvrir le four pour ne pas faire retomber les pâtes levées.' },
        { titre: '117. Fariner légèrement le plan de travail', texte: 'Utilisez juste assez de farine pour éviter que la pâte ne colle sans l’assécher.' },
        { titre: '118. Détailler des légumes en bâtonnets réguliers', texte: 'Jardinière, julienne ou brunoise assurent une cuisson identique sur chaque morceau.' },
        { titre: '119. Faire sauter en petites quantités au wok', texte: 'Gardez une forte chaleur au wok en saisissant de petites portions à la fois.' },
        { titre: '120. Réhydrater les champignons séchés', texte: 'Faites-les tremper dans l’eau tiède et filtrez l’eau de trempage avant de l’ajouter aux sauces.' },
        { titre: '121. Surveiller le sel dans les produits déjà salés', texte: 'Tenez compte de la sauce soja, des olives, des câpres ou des fromages avant d’ajouter du sel.' },
        { titre: '122. Marier douceur et piquant', texte: 'Une pointe de miel, d’ananas ou de courge adoucit et équilibre un piment relevé.' },
        { titre: '123. Préparer des vinaigrettes en bocal', texte: 'Secouez huile, vinaigre, moutarde, sel et poivre dans un bocal fermé pour émulsionner vite.' },
        { titre: '124. Garder des herbes surgelées en secours', texte: 'Ciselées et congelées en sachet ou bac à glaçons, elles dépannent en fin de cuisson.' },
        { titre: '125. Utiliser la chaleur résiduelle', texte: 'Coupez le feu quelques minutes avant la fin pour les légumes ou œufs en fin de cuisson.' },
        { titre: '126. Organiser le réfrigérateur par zones', texte: 'Étagère haute pour prêt à manger, milieu pour produits laitiers/œufs, bas pour viandes crues.' },
        { titre: '127. Sécher les salades avant assaisonnement', texte: 'L’eau dilue la vinaigrette et empêche la sauce d’adhérer aux feuilles.' },
        { titre: '128. Adapter l’acidité selon le plat', texte: 'Citron pour poissons, fruits de mer et légumes verts ; vinaigres variés pour viandes et légumineuses.' },
        { titre: '129. Éviter les cuissons excessives des légumes', texte: 'Visez le croquant-tendre pour préserver saveur, couleur et micronutriments.' },
        { titre: '130. Tenir un menu hebdomadaire modulable', texte: 'Gardez des repères de repas tout en laissant place aux envies et aux arrivages frais.' }
      ]
    },
    finances: {
      titre: '💰 Finances & Épargne',
      liste: [
        // 1–100 : Budget, épargne, revenus, consommation, logement/transport, investissement, fiscalité/protection, psychologie, outils, cap long terme
        { titre: '1. Payez-vous en premier', texte: 'Virez votre épargne dès réception de vos revenus.' },
        { titre: '2. Règle 50/30/20', texte: 'Adoptez une règle souple (ex. 50/30/20 ou adaptée à vos charges réelles).' },
        { titre: '3. Suivi sur 30 jours', texte: 'Suivez vos dépenses sur 30 jours sans jugement pour voir les fuites.' },
        { titre: '4. Charges fixes vs variables', texte: 'Catégorisez les charges fixes vs variables pour connaître votre seuil de survie.' },
        { titre: '5. Enveloppe imprévus', texte: 'Prévoyez une enveloppe « imprévus » mensuelle plutôt que de puiser dans le crédit.' },
        { titre: '6. Bilan mensuel de 15 minutes', texte: 'Faites un bilan mensuel de 15 minutes (solde, dettes, échéances, épargne).' },
        { titre: '7. Règle des 48 heures', texte: 'Distinguons le besoin de l’envie avec une règle de 48 heures avant achat.' },
        { titre: '8. Tableau des abonnements', texte: 'Centralisez vos abonnements dans un tableau avec date de renouvellement.' },
        { titre: '9. Dépenses saisonnières', texte: 'Anticipez les dépenses saisonnières (fêtes, rentrée, assurance, entretien).' },
        { titre: '10. Sous-comptes dédiés', texte: 'Utilisez des sous-comptes dédiés (impôts, projets, urgences) pour éviter la confusion.' },
        { titre: '11. Fonds d’urgence', texte: 'Constituez d’abord un fonds d’urgence (3 à 6 mois de charges essentielles).' },
        { titre: '12. Virement automatisé', texte: 'Automatisez les virements d’épargne le lendemain de la paie.' },
        { titre: '13. Épargne séparée et accessible', texte: 'Gardez l’épargne de précaution accessible mais séparée du compte courant.' },
        { titre: '14. Rentrées exceptionnelles', texte: 'Épargnez les rentrées exceptionnelles (primes, remboursements) à 50 % minimum.' },
        { titre: '15. Arrondi d’épargne', texte: 'Arrondissez vos dépenses vers un pot d’épargne si votre banque le permet.' },
        { titre: '16. Protection de l’épargne projet', texte: 'Ne touchez pas à l’épargne projet pour un achat impulsif.' },
        { titre: '17. Réévaluation des plafonds', texte: 'Réévaluez vos plafonds de sécurité à chaque changement de situation familiale.' },
        { titre: '18. Pouvoir d’achat', texte: 'Protégez votre pouvoir d’achat en évitant de laisser dormir trop de liquidités sans rendement.' },
        { titre: '19. Crédit conso maîtrisé', texte: 'Évitez les prêts à la consommation pour des biens dépréciants.' },
        { titre: '20. Méthode avalanche', texte: 'Remboursez d’abord les dettes au taux le plus élevé.' },
        { titre: '21. Négociation chiffrée', texte: 'Négociez votre rémunération avec des preuves chiffrées de valeur créée.' },
        { titre: '22. Compétence monétisable', texte: 'Monétisez une compétence existante en format court ou mission ponctuelle.' },
        { titre: '23. Revente de l’inutilisé', texte: 'Revendez ce que vous n’utilisez plus depuis 12 mois.' },
        { titre: '24. Droits et aides', texte: 'Vérifiez vos droits et aides (couverture, déductions, exonérations applicables).' },
        { titre: '25. Revenu complémentaire léger', texte: 'Développez une source de revenus complémentaire à faible coût fixe.' },
        { titre: '26. Facturation et relance', texte: 'Facturez vite et relancez poliment pour réduire les tensions de trésorerie.' },
        { titre: '27. Valeur du temps', texte: 'Valorisez le temps gagné dans vos décisions d’achat ou de sous-traitance.' },
        { titre: '28. Freiner l’inflation du style de vie', texte: 'Évitez l’inflation du style de vie à chaque hausse de revenus.' },
        { titre: '29. Audit des commissions', texte: 'Auditez vos commissions (frais de tenue, change, retraits, transferts).' },
        { titre: '30. Paiements internationaux', texte: 'Privilégiez les paiements sans frais cachés à l’international.' },
        { titre: '31. Prix unitaire', texte: 'Comparez au prix unitaire (au kg, litre ou usage).' },
        { titre: '32. Liste et ventre plein', texte: 'Faites vos courses avec une liste et jamais le ventre vide.' },
        { titre: '33. Marques distributeurs', texte: 'Testez les marques distributeurs sur les produits de base.' },
        { titre: '34. Achats hors saison', texte: 'Achetez hors saison pour les vêtements et équipements.' },
        { titre: '35. Réparer avant remplacer', texte: 'Réparez avant de remplacer (couture, pièces détachées, reconditionné).' },
        { titre: '36. Extensions de garantie', texte: 'Évitez les extensions de garantie systématiques sur les petits objets.' },
        { titre: '37. Commandes groupées', texte: 'Regroupez vos commandes pour réduire les frais de livraison.' },
        { titre: '38. Historique des prix', texte: 'Méfiez-vous des faux rabais : vérifiez l’historique des prix.' },
        { titre: '39. Cashback discipliné', texte: 'Utilisez le cashback avec discipline (jamais pour justifier un achat inutile).' },
        { titre: '40. Fins de cycle', texte: 'Attendez les fins de cycle (fins de mois, fins de trimestre, déstockages).' },
        { titre: '41. Isolation et ombrage', texte: 'Optimisez l’isolation et l’ombrage pour réduire la climatisation ou le chauffage.' },
        { titre: '42. Veille prolongée', texte: 'Débranchez les appareils énergivores en veille prolongée.' },
        { titre: '43. Entretien véhicule', texte: 'Entretenez vos véhicules à temps pour éviter les pannes coûteuses.' },
        { titre: '44. Trajets optimisés', texte: 'Planifiez vos trajets pour limiter les allers-retours à vide.' },
        { titre: '45. Comparaison assurances', texte: 'Comparez vos contrats d’assurance tous les ans (franchise, couverture, doublons).' },
        { titre: '46. Éviter la sur-assurance', texte: 'Évitez la sur-assurance sur des biens remplaçables.' },
        { titre: '47. Renégociation annuelle', texte: 'Négociez vos forfaits (internet, mobile, banque) chaque année.' },
        { titre: '48. Covoiturage et mobilité', texte: 'Privilégiez le covoiturage ou les transports adaptés quand c’est pertinent.' },
        { titre: '49. Pression des pneus', texte: 'Vérifiez la pression des pneus régulièrement (sécurité + consommation).' },
        { titre: '50. Audit énergétique', texte: 'Faites un audit énergétique simple de votre logement.' },
        { titre: '51. Bases avant d’investir', texte: 'Formez-vous aux bases (risque, liquidité, horizon, diversification) avant d’investir.' },
        { titre: '52. Horizon de placement', texte: 'Définissez votre horizon de placement avant de choisir un support.' },
        { titre: '53. Diversification', texte: 'Diversifiez pour ne pas dépendre d’un seul actif, secteur ou pays.' },
        { titre: '54. Frais faibles', texte: 'Privilégiez les frais faibles : ils pèsent lourd sur le rendement composé.' },
        { titre: '55. Investissement régulier (DCA)', texte: 'Investissez régulièrement plutôt que d’essayer de deviner le marché.' },
        { titre: '56. Liquidités court terme', texte: 'N’investissez jamais l’argent dont vous avez besoin à court terme.' },
        { titre: '57. Effet de levier', texte: 'Comprenez l’effet de levier avant de l’utiliser (souvent source de pertes rapides).' },
        { titre: '58. Délai émotionnel', texte: 'Évitez les décisions sous euphorie ou panique : imposez-vous un délai.' },
        { titre: '59. Rééquilibrage', texte: 'Rééquilibrez votre allocation une à deux fois par an.' },
        { titre: '60. Fiscalité nette', texte: 'Tenez compte de la fiscalité nette après impôts et frais.' },
        { titre: '61. Archivage structuré', texte: 'Archivez vos justificatifs (factures, reçus, contrats) de façon structurée.' },
        { titre: '62. Anticipation déclarative', texte: 'Anticipez vos déclarations pour éviter majorations et pénalités.' },
        { titre: '63. Patrimoine pro et perso', texte: 'Séparez patrimoine pro et perso quand vous entreprenez.' },
        { titre: '64. Accords écrits clairs', texte: 'Rédigez des accords clairs (prêts familiaux, associations, prestations).' },
        { titre: '65. Clauses bénéficiaires', texte: 'Vérifiez vos bénéficiaires sur les contrats d’épargne ou de prévoyance.' },
        { titre: '66. Sécurité bancaire', texte: 'Protégez vos accès bancaires (2FA, alertes, limites de paiement).' },
        { titre: '67. Relevés vérifiés', texte: 'Vérifiez les relevés chaque mois pour repérer les fraudes tôt.' },
        { titre: '68. Conseil spécialisé', texte: 'Consultez un professionnel pour les montages complexes ou transfrontaliers.' },
        { titre: '69. Réserve hors banque unique', texte: 'Gardez une réserve de liquidités hors banque unique si le contexte local l’exige.' },
        { titre: '70. Inventaire des actifs', texte: 'Documentez vos actifs (inventaire simple, photos, numéros de série).' },
        { titre: '71. Déclencheurs émotionnels', texte: 'Identifiez vos déclencheurs émotionnels (stress, ennui, récompense).' },
        { titre: '72. Compte plaisir', texte: 'Créez un « compte plaisir » pour éviter la frustration totale.' },
        { titre: '73. Comparaisons sociales', texte: 'Évitez les comparaisons sociales : vous ne voyez pas les dettes des autres.' },
        { titre: '74. Dialogue clair', texte: 'Parlez d’argent avec clarté dans le couple ou avec vos associés.' },
        { titre: '75. Corriger le système', texte: 'Acceptez les petites erreurs et corrigez le système plutôt que de culpabiliser.' },
        { titre: '76. Objectif concret', texte: 'Visualisez un objectif concret (dette soldée, projet, liberté de choix).' },
        { titre: '77. Frictions asymétriques', texte: 'Réduisez les frictions pour épargner et augmentez-les pour dépenser.' },
        { titre: '78. Promesses irréalistes', texte: 'Méfiez-vous des promesses de rendement rapide sans risque.' },
        { titre: '79. Célébration sobre', texte: 'Célébrez les jalons atteints sans effacer vos progrès.' },
        { titre: '80. Simplicité durable', texte: 'Gardez la simplicité : un plan compréhensible est un plan tenu.' },
        { titre: '81. Tableau de bord unique', texte: 'Utilisez un seul tableau de bord clair plutôt que 5 applications éparpillées.' },
        { titre: '82. Rituel du lundi', texte: 'Faites le point sur vos échéances chaque lundi matin.' },
        { titre: '83. Factures automatisées', texte: 'Réglez vos factures récurrentes en prélèvement ou rappel programmé.' },
        { titre: '84. Petite monnaie', texte: 'Gardez de la petite monnaie pour les achats quotidiens sans minimum carte.' },
        { titre: '85. Taux de change', texte: 'Vérifiez les taux de change avant tout achat en devises.' },
        { titre: '86. Qualité sur outils pro', texte: 'Privilégiez la qualité durable sur les outils de travail.' },
        { titre: '87. Crédit gratuit piège', texte: 'Évitez les achats « à crédit gratuit » qui encouragent la surconsommation.' },
        { titre: '88. Patrimoine net annuel', texte: 'Faites une revue annuelle de votre patrimoine net (actifs moins passifs).' },
        { titre: '89. Coût en heures de travail', texte: 'Notez le coût en heures de travail d’un achat non essentiel.' },
        { titre: '90. Contacts bancaires hors ligne', texte: 'Gardez une copie hors ligne de vos contacts bancaires d’urgence.' },
        { titre: '91. Réduction des charges fixes', texte: 'Réduisez vos charges fixes : c’est le levier le plus durable.' },
        { titre: '92. Santé et compétences', texte: 'Investissez dans votre santé et vos compétences : meilleur ROI de départ.' },
        { titre: '93. Préparation tôt', texte: 'Préparez la transmission ou la retraite tôt, même par petits montants.' },
        { titre: '94. Cycles de vie', texte: 'Adaptez votre épargne aux cycles de vie (études, logement, pivot pro).' },
        { titre: '95. Prudence face aux modes', texte: 'Restez prudent face aux modes (crypto, spéculation, montages opaques).' },
        { titre: '96. Mesure de résilience', texte: 'Mesurez la résilience (combien de mois tenez-vous sans revenu).' },
        { titre: '97. Marge de manœuvre', texte: 'Gardez une marge de manœuvre dans vos engagements financiers.' },
        { titre: '98. Révision annuelle', texte: 'Révisez vos objectifs tous les ans selon vos priorités réelles.' },
        { titre: '99. Entourage rigoureux', texte: 'Entourez-vous de personnes rigoureuses sur la gestion.' },
        { titre: '100. Sérénité sur l’apparence', texte: 'Priorisez la sérénité financière sur l’apparence.' },

        // 101–130 : 30 astuces supplémentaires en finances et épargne
        { titre: '101. Règle des 10 secondes en caisse', texte: 'Avant de payer un article non prévu, demandez-vous si vous l’achèteriez encore demain au même prix.' },
        { titre: '102. Méthode boule de neige en complément', texte: 'Solder une petite dette rapide peut libérer de la motivation tout en gardant le cap sur les taux élevés.' },
        { titre: '103. Surveiller le taux d’endettement', texte: 'Gardez vos mensualités totales de crédit sous un seuil confortable pour préserver votre respiration mensuelle.' },
        { titre: '104. Éviter de co-signer à la légère', texte: 'Se porter caution engage votre propre capacité financière et votre historique en cas d’impayé.' },
        { titre: '105. Renégocier les contrats d’énergie', texte: 'Vérifiez régulièrement la puissance souscrite et les options tarifaires adaptées à votre usage réel.' },
        { titre: '106. Réduire le gaspillage alimentaire chiffré', texte: 'Estimez ce que vous jetez chaque mois : c’est souvent de l’épargne directe à récupérer.' },
        { titre: '107. Acheter d’occasion les équipements évolutifs', texte: 'Pour des objets qui changent vite (vêtements d’enfants, matériel d’appoint), l’occasion est souvent plus rentable.' },
        { titre: '108. Vérifier les conditions de retrait d’un placement', texte: 'Assurez-vous de connaître délais, pénalités et liquidité avant de bloquer des fonds.' },
        { titre: '109. Ne pas confondre rendement brut et net', texte: 'Comparez toujours les supports à rendement net après frais de gestion, d’entrée et fiscalité.' },
        { titre: '110. Plafonner les dépenses de prestige', texte: 'Fixez un budget strict et plafonné pour les articles de statut ou de mode.' },
        { titre: '111. Utiliser un budget zéro basé sur les flux', texte: 'Affectez chaque unité de revenu entrant à une destination claire (charges, épargne, projet, plaisir).' },
        { titre: '112. Faire un audit des paiements mobiles', texte: 'Vérifiez frais de transfert, retrait et paiement marchand pour choisir le canal le plus économique.' },
        { titre: '113. Garder une enveloppe « cadeaux et événements »', texte: 'Lissee sur 12 mois, elle évite les fins d’année tendues sur la trésorerie.' },
        { titre: '114. Demander systématiquement un reçu ou une facture', texte: 'Essentiel pour le suivi budgétaire, la garantie, le SAV ou la comptabilité.' },
        { titre: '115. Éviter les achats impulsifs nocturnes', texte: 'La fatigue du soir favorise les décisions d’achat peu rationnelles.' },
        { titre: '116. Comparer location vs achat avec lucidité', texte: 'Intégrez entretien, taxes, assurance, vacance et horizon de détention dans votre calcul.' },
        { titre: '117. Protéger ses revenus par une prévoyance adaptée', texte: 'Un arrêt de travail ou un accident peut impacter durablement un foyer ou une activité.' },
        { titre: '118. Mettre à jour ses procurations et accès', texte: 'Assurez-vous que les procédures et contacts clés sont clairs en cas d’indisponibilité.' },
        { titre: '119. Profiter des périodes de gratuité légale ou bancaire', texte: 'Vérifiez les avantages liés à votre statut, âge, domiciliation ou offre packagée utile.' },
        { titre: '120. Réinvestir une part des gains', texte: 'Affectez une fraction des revenus supplémentaires à des actifs ou compétences productives.' },
        { titre: '121. Éviter le découvert récurrent', texte: 'Un découvert permanent coûte cher en agios et masque le vrai niveau de dépenses.' },
        { titre: '122. Fixer un plafond d’achat sans validation', texte: 'Décidez d’un montant au-delà duquel un temps de réflexion ou un avis est obligatoire.' },
        { titre: '123. Préparer les rentrées scolaires à l’avance', texte: 'Étalez l’achat des fournitures et uniformes sur plusieurs mois.' },
        { titre: '124. Surveiller les hausses silencieuses d’abonnements', texte: 'Les petits ajustements tarifaires annuels s’accumulent s’ils ne sont pas contrôlés.' },
        { titre: '125. Privilégier les achats polyvalents', texte: 'Un vêtement ou outil qui sert dans plusieurs contextes réduit le coût par utilisation.' },
        { titre: '126. Tenir un registre des prêts accordés', texte: 'Notez montants, dates et modalités convenues pour éviter oublis et malentendus.' },
        { titre: '127. Éviter les placements inconnus ou complexes', texte: 'N’investissez pas dans un mécanisme que vous ne pouvez pas expliquer simplement.' },
        { titre: '128. Sécuriser son mot de passe et PIN financier', texte: 'Changez-les si un appareil est perdu ou si une activité inhabituelle apparaît.' },
        { titre: '129. Caler l’épargne sur les saisons de revenus', texte: 'Si vos revenus sont irréguliers, lissez votre budget sur une moyenne prudente.' },
        { titre: '130. Évaluer la liberté gagnée', texte: 'Mesurez vos progrès financiers à votre capacité à dire non et à absorber les imprévus.' }
      ]
    },
    technologie: {
      titre: '💻 Technologie & Numérique',
      liste: [
        // 1–100 : Sécurité, sauvegardes, système/mobile, réseau, recherche/IA, productivité/automatisation, communication, ergonomie, web/dév, veille
        { titre: '1. Mises à jour', texte: 'Installez toujours les correctifs de sécurité.' },
        { titre: '2. Mots de passe', texte: 'Utilisez des clés robustes et uniques.' },
        { titre: '3. Double authentification (2FA)', texte: 'Activez la 2FA sur tous les comptes critiques (priorité aux apps ou clés matérielles).' },
        { titre: '4. Gestionnaire de mots de passe', texte: 'Utilisez un gestionnaire avec des mots de passe uniques et longs.' },
        { titre: '5. E-mail principal isolé', texte: 'Ne réutilisez jamais le mot de passe de votre e-mail principal.' },
        { titre: '6. Sessions actives', texte: 'Vérifiez les sessions actives et déconnectez les appareils inconnus.' },
        { titre: '7. Vigilance liens et expéditeurs', texte: 'Méfiez-vous des liens raccourcis et vérifiez l’adresse réelle de l’expéditeur.' },
        { titre: '8. Permissions tierces', texte: 'Limitez les permissions des applications tierces (OAuth, accès Drive/Mail).' },
        { titre: '9. Alias e-mail', texte: 'Utilisez des alias e-mail pour les inscriptions secondaires.' },
        { titre: '10. Chiffrement', texte: 'Chiffrez vos disques et sauvegardes sensibles.' },
        { titre: '11. Verrouillage automatique', texte: 'Verrouillez automatiquement vos écrans après 1–2 minutes d’inactivité.' },
        { titre: '12. Audit trimestriel', texte: 'Faites un audit de sécurité trimestriel.' },
        { titre: '13. Règle 3-2-1', texte: 'Appliquez la règle 3-2-1 (3 copies, 2 supports, 1 hors site/cloud).' },
        { titre: '14. Test de restauration', texte: 'Testez la restauration de vos sauvegardes : une sauvegarde non testée est incertaine.' },
        { titre: '15. Nommage clair', texte: 'Nommez vos fichiers clairement (AAAA-MM-JJ_projet_v1.ext).' },
        { titre: '16. Source de vérité', texte: 'Gardez une source de vérité pour éviter les doublons contradictoires.' },
        { titre: '17. Formats ouverts', texte: 'Exportez vos données critiques dans des formats ouverts (CSV, PDF, JSON).' },
        { titre: '18. Nettoyage du cloud', texte: 'Nettoyez le cloud (anciens exports, fichiers temporaires) pour éviter les quotas saturés.' },
        { titre: '19. Historique de versions', texte: 'Activez l’historique de versions sur vos documents clés.' },
        { titre: '20. Pas de secrets en clair', texte: 'Ne stockez pas de secrets (clés API, mots de passe) dans du code public.' },
        { titre: '21. Dossiers modèles', texte: 'Utilisez des dossiers modèles pour démarrer chaque projet proprement.' },
        { titre: '22. Archivage des projets clos', texte: 'Archivez les projets clos hors de votre espace de travail actif.' },
        { titre: '23. Correctifs rapides', texte: 'Installez les mises à jour de sécurité rapidement, après sauvegarde des travaux critiques.' },
        { titre: '24. Redémarrage périodique', texte: 'Redémarrez périodiquement vos appareils pour vider certains états transitoires.' },
        { titre: '25. Tri des apps et arrière-plan', texte: 'Désinstallez les apps inutilisées et coupez l’actualisation en arrière-plan des plus gourmandes.' },
        { titre: '26. Espace libre', texte: 'Gardez 15–20 % d’espace libre sur le stockage principal.' },
        { titre: '27. Mode sombre OLED', texte: 'Utilisez le mode sombre sur écrans OLED pour le confort et l’autonomie.' },
        { titre: '28. Luminosité et widgets', texte: 'Réglez la luminosité automatique et limitez les widgets lourds.' },
        { titre: '29. Mode hors ligne anticipé', texte: 'Téléchargez cartes, docs et médias avant les zones à faible couverture.' },
        { titre: '30. Santé de la batterie', texte: 'Préservez la batterie (évitez la chaleur extrême, charges modérées quand possible).' },
        { titre: '31. Raccourcis et commandes', texte: 'Configurez les raccourcis clavier et commandes rapides.' },
        { titre: '32. Confidentialité pub et GPS', texte: 'Vérifiez les paramètres de confidentialité publicitaire et de localisation.' },
        { titre: '33. Réseaux publics sécurisés', texte: 'Préférez le Wi-Fi chiffré ou un VPN fiable sur les réseaux publics.' },
        { titre: '34. Sécurisation du routeur', texte: 'Changez le mot de passe par défaut de votre routeur et segmentez un réseau invité.' },
        { titre: '35. DNS filtré ou sécurisé', texte: 'Utilisez le DNS filtré ou sécurisé si pertinent.' },
        { titre: '36. Connexion de secours', texte: 'Gardez une solution de secours (partage de connexion, eSIM, câble).' },
        { titre: '37. Test avant appel clé', texte: 'Testez le débit et la latence avant une visioconférence importante.' },
        { titre: '38. Câble pour gros flux', texte: 'Privilégiez le câble pour les transferts lourds ou le direct.' },
        { titre: '39. Isolation stricte', texte: 'Désactivez Bluetooth/Wi-Fi si vous cherchez une isolation stricte.' },
        { titre: '40. Compression des pièces jointes', texte: 'Compressez les pièces jointes lourdes avant envoi.' },
        { titre: '41. Liens à droits limités', texte: 'Utilisez des liens de partage à droits limités (lecture seule, expiration).' },
        { titre: '42. Opérations de masse hors synchro', texte: 'Évitez de travailler sur des fichiers synchronisés en direct lors d’opérations de masse.' },
        { titre: '43. Opérateurs de recherche', texte: 'Utilisez les opérateurs de recherche (guillemets, site:, filtres de date).' },
        { titre: '44. Favoris organisés', texte: 'Gardez vos favoris structurés par dossiers plutôt qu’en vrac.' },
        { titre: '45. Blocage des scripts intrusifs', texte: 'Bloquez les scripts/pubs intrusifs pour accélérer le chargement et réduire les pièges.' },
        { titre: '46. Vérification des sources', texte: 'Vérifiez les sources et dates avant de relayer une information.' },
        { titre: '47. Contexte précis pour l’IA', texte: 'Donnez un contexte précis à l’IA (rôle, contraintes, format attendu, exemples).' },
        { titre: '48. Itérations courtes', texte: 'Itérez en petites étapes plutôt que de demander un bloc monolithique irrécupérable.' },
        { titre: '49. Vérification factuelle', texte: 'Exigez la vérification sur les chiffres, liens, lois, codes et menus.' },
        { titre: '50. Brouillon vs validation', texte: 'Séparez brouillon et validation : l’IA accélère, l’humain tranche.' },
        { titre: '51. Anonymisation', texte: 'Anonymisez les données sensibles avant de les coller dans un outil externe.' },
        { titre: '52. Prompts modèles', texte: 'Gardez des prompts modèles pour vos tâches récurrentes.' },
        { titre: '53. Automatisation récurrente', texte: 'Automatisez les tâches répétitives (webhooks, scripts, filtres e-mail, règles).' },
        { titre: '54. Expansion de texte', texte: 'Utilisez l’expansion de texte pour signatures, réponses et formules.' },
        { titre: '55. Raccourcis essentiels', texte: 'Maîtrisez copier/coller sans mise en forme, recherche et annulation rapide.' },
        { titre: '56. Feuilles de calcul fiables', texte: 'Standardisez vos feuilles (validations, formats uniques, zéro formule cassée).' },
        { titre: '57. Données brutes vs vues', texte: 'Séparez données brutes et vues/rapports.' },
        { titre: '58. Erreurs et logs clairs', texte: 'Prévoyez des messages d’erreur clairs et des logs exploitables.' },
        { titre: '59. Éviter les usines à gaz', texte: 'Un outil simple utilisé vaut mieux qu’une suite complexe.' },
        { titre: '60. Documentation courte', texte: 'Documentez vos workflows en 5 lignes avec captures.' },
        { titre: '61. Préproduction', texte: 'Testez les changements en environnement de préproduction quand c’est possible.' },
        { titre: '62. Plan de rollback', texte: 'Gardez un plan de rollback avant toute mise à jour majeure.' },
        { titre: '63. Objets d’e-mail explicites', texte: 'Écrivez des objets d’e-mail explicites avec statut et échéance.' },
        { titre: '64. Fils courts et synthèses', texte: 'Utilisez des fils courts et résumez les décisions en fin d’échange.' },
        { titre: '65. Canaux par usage', texte: 'Définissez des canaux par usage (urgent vs info vs archive).' },
        { titre: '66. Asynchrone par défaut', texte: 'Privilégiez l’asynchrone pour les mises à jour sans débat immédiat.' },
        { titre: '67. Préparation visio', texte: 'Vérifiez micro, caméra et éclairage 2 minutes avant l’appel.' },
        { titre: '68. Ordre du jour et partage ciblé', texte: 'Partagez l’ordre du jour et l’écran pertinent uniquement.' },
        { titre: '69. Décisions tracées', texte: 'Enregistrez les décisions (qui, quoi, quand) à la fin des réunions.' },
        { titre: '70. Fuseaux et heures ouvrées', texte: 'Respectez les fuseaux horaires et heures ouvrées.' },
        { titre: '71. Moins de « répondre à tous »', texte: 'Évitez les réponses à tous inutiles.' },
        { titre: '72. Tickets structurés', texte: 'Utilisez des modèles pour signaler un bug (étapes, attendu, obtenu).' },
        { titre: '73. Règle 20-20-20', texte: 'Appliquez la règle 20-20-20 pour reposer vos yeux.' },
        { titre: '74. Ergonomie d’écran', texte: 'Alignez l’écran à hauteur des yeux et à distance d’un bras.' },
        { titre: '75. Notifications coupées en focus', texte: 'Coupez les notifications non critiques pendant les blocs de travail.' },
        { titre: '76. Cadre du défilement', texte: 'Limitez le défilement infini en fixant une durée ou un créneau.' },
        { titre: '77. Réveil sans écran', texte: 'Évitez de consulter les écrans dès les 15 premières minutes du réveil.' },
        { titre: '78. Ne pas déranger programmé', texte: 'Utilisez le mode Ne pas déranger programmé.' },
        { titre: '79. Désabonnement régulier', texte: 'Désabonnez-vous des newsletters non lues depuis 3 mois.' },
        { titre: '80. Boîte proche de zéro', texte: 'Traitez, archivez, déléguez ou planifiez chaque message entrant.' },
        { titre: '81. Nettoyage numérique mensuel', texte: 'Faites un tri mensuel des téléchargements, captures et doublons.' },
        { titre: '82. Déconnexion le week-end', texte: 'Déconnectez-vous vraiment le week-end.' },
        { titre: '83. Mobile-first et toucher', texte: 'Concevez mobile-first avec zones tactiles confortables.' },
        { titre: '84. Contrastes et typographie', texte: 'Contrôlez les contrastes et la lisibilité typographique.' },
        { titre: '85. Optimisation des images', texte: 'Optimisez dimensions, formats légers et textes alternatifs.' },
        { titre: '86. Confirmation destructive', texte: 'Demandez confirmation avant toute action destructive ou envoi massif.' },
        { titre: '87. Sécurité côté serveur', texte: 'Gérez les permissions côté serveur (ne fiez jamais uniquement à l’UI).' },
        { titre: '88. États vides, chargement, erreur', texte: 'Prévoyez des états vides, de chargement et d’erreur propres.' },
        { titre: '89. Cache et requêtes utiles', texte: 'Évitez les requêtes redondantes et mettez en cache ce qui change peu.' },
        { titre: '90. Composants et nommage', texte: 'Gardez des composants réutilisables et un nommage cohérent.' },
        { titre: '91. Test sur réseau lent', texte: 'Vérifiez les performances sur réseau lent (3G/4G instable).' },
        { titre: '92. Relecture des diffs', texte: 'Relisez les diffs avant de déployer.' },
        { titre: '93. Veille sélective', texte: 'Suivez 3–5 sources fiables plutôt que 50 flux.' },
        { titre: '94. Projet pilote', texte: 'Expérimentez sur un petit projet avant d’adopter une stack.' },
        { titre: '95. Coût total de possession', texte: 'Évaluez hébergement, maintenance et dépendance à long terme.' },
        { titre: '96. Migration anticipée', texte: 'Planifiez la migration des services en fin de vie.' },
        { titre: '97. Maîtrise domaine et DNS', texte: 'Gardez la maîtrise de vos noms de domaine et DNS.' },
        { titre: '98. Base de commandes personnelle', texte: 'Notez vos commandes et solutions dans une base personnelle.' },
        { titre: '99. Dépendances maîtrisées', texte: 'Méfiez-vous des dépendances superflues qui alourdissent la sécurité.' },
        { titre: '100. Réflexes anti-phishing et fiabilité', texte: 'Formez l’équipe aux réflexes anti-phishing, révisez la stack chaque année et privilégiez la fiabilité.' },

        // 101–130 : 30 astuces supplémentaires en technologie et numérique
        { titre: '101. Utiliser des clés d’accès (Passkeys)', texte: 'Adoptez les passkeys lorsque le service le propose : plus rapides et résistantes au phishing par mot de passe.' },
        { titre: '102. Isoler les navigateurs ou profils', texte: 'Séparez profil professionnel et profil personnel pour éviter les mélanges de comptes et cookies.' },
        { titre: '103. Effacer le cache de manière ciblée', texte: 'Videz le cache d’un site précis en cas d’affichage obsolète plutôt que de tout réinitialiser.' },
        { titre: '104. Vérifier les certificats et URLs', texte: 'Repérez les fautes subtiles dans les noms de domaine imitant des services connus.' },
        { titre: '105. Garder un récupérateur de codes 2FA', texte: 'Enregistrez les codes de secours hors ligne dans un endroit sûr en cas de perte du téléphone.' },
        { titre: '106. Désactiver l’exécution automatique de scripts suspects', texte: 'Gardez vos lecteurs de documents et systèmes configurés avec prudence.' },
        { titre: '107. Utiliser le contrôle de version même solo', texte: 'Un dépôt Git ou un historique structuré sauve d’une régression ou d’une fausse manipulation.' },
        { titre: '108. Écrire des variables et fonctions explicites', texte: 'Des noms clairs réduisent le besoin de commentaires superflus et facilitent la reprise.' },
        { titre: '109. Valider les entrées utilisateur', texte: 'Nettoyez et contrôlez les formats attendus côté client et côté serveur.' },
        { titre: '110. Surveiller la taille du bundle et des assets', texte: 'Allégez les scripts inutiles pour accélérer le premier affichage sur mobile.' },
        { titre: '111. Tester l’accessibilité clavier et focus', texte: 'Vérifiez la navigation au clavier, l’ordre de tabulation et la visibilité du focus.' },
        { titre: '112. Standardiser les dates en ISO (AAAA-MM-JJ)', texte: 'Évite les ambiguïtés entre formats jour/mois et mois/jour dans les exports et fichiers.' },
        { titre: '113. Faire des exports CSV encodés proprement', texte: 'Prévoyez l’UTF-8 et des séparateurs cohérents pour éviter les caractères cassés.' },
        { titre: '114. Automatiser les sauvegardes planifiées', texte: 'Ne laissez pas la sauvegarde dépendre uniquement de votre mémoire un jour chargé.' },
        { titre: '115. Révoquer les accès des anciens prestataires', texte: 'Retirez comptes, clés et droits d’accès dès la fin d’une mission ou d’un rôle.' },
        { titre: '116. Éviter de laisser des sessions ouvertes sur poste partagé', texte: 'Déconnectez-vous systématiquement ou utilisez une fenêtre privée.' },
        { titre: '117. Compresser les vidéos et photos avant partage', texte: 'Économisez bande passante, stockage et temps de chargement pour vos destinataires.' },
        { titre: '118. Utiliser des modèles de réponses rapides', texte: 'Gagnez du temps sur les demandes fréquentes tout en personnalisant l’essentiel.' },
        { titre: '119. Structurer un wiki ou base de connaissances', texte: 'Classez par thèmes et gardez des pages courtes, à jour et faciles à retrouver.' },
        { titre: '120. Limiter les onglets ouverts', texte: 'Fermez ou mettez en favoris les onglets non utilisés pour préserver la mémoire et l’attention.' },
        { titre: '121. Vérifier les autorisations micro et caméra', texte: 'Accordez l’accès uniquement aux applications qui en ont besoin et pendant l’usage.' },
        { titre: '122. Mettre à jour les routeurs et firmwares', texte: 'Les équipements réseau ont aussi besoin de correctifs de sécurité réguliers.' },
        { titre: '123. Garder un câble de charge et une clé/adaptateur de secours', texte: 'Anticipez les connectiques manquantes en déplacement ou présentation.' },
        { titre: '124. Tester la lisibilité sur plusieurs tailles d’écran', texte: 'Vérifiez petit smartphone, grand écran et orientation paysage/portrait.' },
        { titre: '125. Documenter les variables d’environnement', texte: 'Listez les variables nécessaires sans y inscrire de valeurs secrètes.' },
        { titre: '126. Limiter la verbosité des logs en production', texte: 'Évitez d’exposer des données personnelles ou jetons sensibles dans les journaux.' },
        { titre: '127. Planifier la maintenance hors heures de pointe', texte: 'Réduisez l’impact sur les utilisateurs lors des opérations sensibles.' },
        { titre: '128. Faire une pause visuelle toutes les heures', texte: 'Levez-vous, hydratez-vous et relâchez la nuque et les épaules.' },
        { titre: '129. Choisir des formats pérennes pour l’archive', texte: 'PDF/A, texte brut, Markdown, CSV ou JSON restent lisibles longtemps.' },
        { titre: '130. Garder l’outil au service du besoin', texte: 'Si un outil crée plus de friction qu’il n’en résout, simplifiez ou changez.' }
      ]
    },
    sport: {
      titre: '⚽ Sport & Fitness',
      liste: [
        // 1–100 : Programmation, échauffement/mobilité, force, cardio, nutrition/hydratation, blessures, récupération/mental, maison/plein air, longévité, micro-routines
        { titre: '1. Échauffement', texte: '10 minutes de mobilisation articulaire.' },
        { titre: '2. Régularité', texte: 'Mieux vaut 3 séances modérées par semaine.' },
        { titre: '3. Objectif mesurable', texte: 'Définissez distance, charge, fréquence ou temps.' },
        { titre: '4. Volume tenable', texte: 'Commencez par un volume réaliste avant d’ajouter des jours.' },
        { titre: '5. Surcharge progressive', texte: 'Progressez graduellement sur répétitions, charge, contrôle ou densité.' },
        { titre: '6. Agenda verrouillé', texte: 'Planifiez vos séances comme des rendez-vous non négociables.' },
        { titre: '7. Sac prêt la veille', texte: 'Préparez vos affaires la veille pour éliminer la friction du matin.' },
        { titre: '8. Séance minimale (15 min)', texte: 'Gardez un format court pour les jours de fatigue ou de déplacement.' },
        { titre: '9. Carnet d’entraînement', texte: 'Suivez vos séances pour objectiver vos progrès.' },
        { titre: '10. Repos adaptés', texte: 'Respectez les temps de repos entre séries selon l’objectif.' },
        { titre: '11. Semaine allégée (deload)', texte: 'Prévoyez une semaine plus légère toutes les 4 à 8 semaines.' },
        { titre: '12. Changer au bon moment', texte: 'Ajustez le programme quand la progression stagne durablement, pas chaque semaine.' },
        { titre: '13. Échauffement dynamique', texte: 'Échauffez-vous dynamiquement (5–10 min) avant de charger.' },
        { titre: '14. Articulations clés', texte: 'Mobilisez chevilles, hanches, colonne thoracique et épaules.' },
        { titre: '15. Séries d’approche', texte: 'Faites des séries progressives sur les mouvements composés.' },
        { titre: '16. Étirements longs au bon moment', texte: 'Gardez les étirements statiques longs plutôt après la séance ou le soir.' },
        { titre: '17. Amplitude contrôlée', texte: 'Travaillez l’amplitude contrôlée avant d’ajouter du poids.' },
        { titre: '18. Gainage anti-rotation', texte: 'Intégrez du gainage anti-rotation pour protéger le bas du dos.' },
        { titre: '19. Travail unilatéral', texte: 'Corrigez les déséquilibres gauche/droite avec des exercices unilatéraux.' },
        { titre: '20. Poignets et coudes', texte: 'Échauffez poignets et coudes avant pompes, tractions ou charges.' },
        { titre: '21. Dorsiflexion de cheville', texte: 'Ne négligez pas la mobilité de cheville pour un squat propre.' },
        { titre: '22. Décompression du soir', texte: 'Consacrez 5 minutes le soir à la décompression posturale.' },
        { titre: '23. Patrons moteurs', texte: 'Maîtrisez pousser, tirer, squat, charnière de hanche et porter.' },
        { titre: '24. Technique avant l’égo', texte: 'Priorisez la technique : l’égo coûte des blessures.' },
        { titre: '25. Phase excentrique', texte: 'Contrôlez la descente pour plus de stimulus et de sécurité.' },
        { titre: '26. Respiration intentionnelle', texte: 'Gainage sur l’effort lourd et expiration maîtrisée.' },
        { titre: '27. Répétitions en réserve (RIR)', texte: 'Utilisez le RIR pour gérer la fatigue nerveuse.' },
        { titre: '28. Polyarticulaires et isolations', texte: 'Combinez mouvements globaux et isolations ciblées.' },
        { titre: '29. Dos et ischios', texte: 'N’oubliez pas le dos et les ischios pour équilibrer posture et genoux.' },
        { titre: '30. Stabilisateurs', texte: 'Renforcez coiffe des rotateurs et moyens fessiers.' },
        { titre: '31. Prises variées', texte: 'Variez pronation, supination et prise neutre pour le confort articulaire.' },
        { titre: '32. Courbatures non obligatoires', texte: 'Ne cherchez pas la courbature à tout prix pour juger d’une séance.' },
        { titre: '33. Base aérobie', texte: 'Construisez l’endurance fondamentale où l’on peut parler.' },
        { titre: '34. Fractionné dosé', texte: 'Ajoutez HIIT ou sprints avec parcimonie (1–2x/semaine max).' },
        { titre: '35. Mouvement quotidien (NEAT)', texte: 'Augmentez marche, escaliers et déplacements actifs.' },
        { titre: '36. Supports variés', texte: 'Alternez course, vélo, rameur, natation ou corde à sauter.' },
        { titre: '37. Fréquence cardiaque ou RPE', texte: 'Surveillez l’intensité via fréquence cardiaque ou effort perçu.' },
        { titre: '38. Départ progressif', texte: 'Ne partez pas à bloc sur les 5 premières minutes d’une sortie.' },
        { titre: '39. Circuits courts', texte: 'Intégrez des circuits métaboliques courts quand le temps manque.' },
        { titre: '40. Terrain et chaussures', texte: 'Adaptez la course au terrain et à vos chaussures.' },
        { titre: '41. Cadence de course', texte: 'Travaillez la cadence pour limiter le freinage à chaque foulée.' },
        { titre: '42. Sortie facile = facile', texte: 'Gardez vos sorties d’aisance à faible intensité.' },
        { titre: '43. Répartition protéique', texte: 'Répartissez vos protéines sur la journée selon vos objectifs.' },
        { titre: '44. Glucides ciblés', texte: 'Adaptez les glucides à l’intensité et au volume d’entraînement.' },
        { titre: '45. Hydratation continue', texte: 'Hydratez-vous avant, pendant et après l’effort, surtout au chaud.' },
        { titre: '46. Électrolytes si besoin', texte: 'Ajoutez des électrolytes lors des séances longues ou très transpirantes.' },
        { titre: '47. Digestion avant séance', texte: 'Évitez les repas très riches en fibres ou graisses juste avant l’effort.' },
        { titre: '48. Collation digeste', texte: 'Prenez une collation légère 60–90 min avant si nécessaire.' },
        { titre: '49. Pas de compensation excessive', texte: 'Ne justifiez pas des excès alimentaires systématiques par le sport.' },
        { titre: '50. Déficit ou surplus modéré', texte: 'Visez des ajustements graduels pour préserver performance et muscle.' },
        { titre: '51. Sommeil et recomposition', texte: 'Dormez suffisamment pour soutenir la récupération et la masse maigre.' },
        { titre: '52. Compléments en appoint', texte: 'Gardez les compléments comme appoint pratique, jamais comme base.' },
        { titre: '53. Gêne vs douleur aiguë', texte: 'Stoppez si une douleur articulaire ou aiguë s’accentue.' },
        { titre: '54. Pas de pics soudains', texte: 'Évitez les augmentations brusques de volume ou d’intensité.' },
        { titre: '55. Tendons renforcés', texte: 'Renforcez les tendons par charges progressives et isométrie.' },
        { titre: '56. Amorti des chaussures', texte: 'Remplacez vos chaussures de course quand l’amorti est affaissé.' },
        { titre: '57. Réception en pliométrie', texte: 'Soignez l’amorti, le silence et l’alignement genou-orteil.' },
        { titre: '58. Sommeil post-séance lourde', texte: 'Protégez le sommeil après les séances exigeantes.' },
        { titre: '59. Échauffement matinal plus long', texte: 'Échauffez-vous davantage quand vous vous entraînez tôt.' },
        { titre: '60. Pas de geste brusque à froid', texte: 'Évitez les mouvements explosifs sans préparation.' },
        { titre: '61. Avis professionnel', texte: 'Consultez un kiné ou médecin du sport face à une douleur persistante.' },
        { titre: '62. Reprise progressive', texte: 'Revenez par paliers après un arrêt maladie ou blessure.' },
        { titre: '63. Retour au calme', texte: 'Faites 3–5 minutes de retour au calme en fin de séance.' },
        { titre: '64. Respiration post-séance', texte: 'Utilisez la respiration lente pour abaisser la tension.' },
        { titre: '65. Évaluation de fatigue', texte: 'Évaluez votre état de forme et de fatigue au réveil.' },
        { titre: '66. Ajuster selon manque de sommeil', texte: 'Déplacez ou allégez une séance non prioritaire si vous avez très peu dormi.' },
        { titre: '67. Se filmer ponctuellement', texte: 'Vérifiez alignement et amplitude en vidéo de temps en temps.' },
        { titre: '68. Binôme ou groupe', texte: 'Entraînez-vous à plusieurs pour renforcer l’assiduité.' },
        { titre: '69. Playlist dédiée', texte: 'Créez une playlist associée à votre rythme d’effort.' },
        { titre: '70. Séance sans distraction', texte: 'Séparez entraînement et défilement sur téléphone.' },
        { titre: '71. Accepter les plateaux', texte: 'Les plateaux font partie de la progression ; restez régulier.' },
        { titre: '72. Records techniques', texte: 'Célébrez la propreté du mouvement autant que la charge.' },
        { titre: '73. Matériel polyvalent', texte: 'Élastiques, haltères ou kettlebell et tapis suffisent pour beaucoup d’exercices.' },
        { titre: '74. Tempo contrôlé', texte: 'Ralentissez le tempo pour augmenter la difficulté avec des charges légères.' },
        { titre: '75. Mobilier sécurisé', texte: 'Utilisez uniquement des supports stables et solides.' },
        { titre: '76. Exercices de porté (carries)', texte: 'La marche avec charges renforce poigne, tronc et endurance.' },
        { titre: '77. Horaires frais', texte: 'Privilégiez les heures fraîches en climat chaud.' },
        { titre: '78. Soleil et eau dehors', texte: 'Protégez-vous du soleil et emportez de l’eau en extérieur.' },
        { titre: '79. Varier les terrains', texte: 'Pentes, sprints courts ou jeux d’appuis enrichissent la motricité.' },
        { titre: '80. Routine pluie (10 min)', texte: 'Gardez un format court à domicile pour les jours de pluie.' },
        { titre: '81. AMRAP et EMOM mesurés', texte: 'Utilisez ces formats avec modération pour garder la qualité d’exécution.' },
        { titre: '82. Stabilité du sol', texte: 'Vérifiez l’adhérence et la planéité avant tout saut ou charge.' },
        { titre: '83. Force du bas du corps', texte: 'Indispensable pour l’autonomie, l’équilibre et le métabolisme.' },
        { titre: '84. Équilibre et proprioception', texte: 'Travaillez-les à tout âge pour la stabilité articulaire.' },
        { titre: '85. Rotations contrôlées', texte: 'Intégrez des mouvements de rotation maîtrisés pour le quotidien.' },
        { titre: '86. Porter au quotidien', texte: 'Fléchissez les hanches et gardez la charge proche du centre de gravité.' },
        { titre: '87. Éviter les défis non encadrés', texte: 'Méfiez-vous des challenges extrêmes ou inadaptés à votre niveau.' },
        { titre: '88. Sport et loisir', texte: 'Randonnée, danse ou sports de raquette entretiennent le plaisir.' },
        { titre: '89. Bilan après long arrêt', texte: 'Faites un point médical avant une reprise intense après long arrêt.' },
        { titre: '90. Adapter au moment présent', texte: 'Ajustez l’intensité selon votre cycle, forme ou contrainte du jour.' },
        { titre: '91. Trois repères simples', texte: 'Régularité, technique et récupération.' },
        { titre: '92. Vision 10–20 ans', texte: 'La meilleure séance est celle qui vous permet de revenir demain.' },
        { titre: '93. 20 squats toutes les 2 heures', texte: 'Activez les jambes lors des longues séquences assises.' },
        { titre: '94. 30 s de gainage avant la douche', texte: 'Un repère simple pour ancrer le gainage.' },
        { titre: '95. Marche de 10 min après déjeuner', texte: 'Aide la digestion et rompt la sédentarité.' },
        { titre: '96. Fentes en rangeant', texte: 'Faites quelques fentes contrôlées en circulant dans la maison.' },
        { titre: '97. Fléchisseurs de hanche', texte: 'Étirez-les doucement après une longue station assise.' },
        { titre: '98. Pompes inclinées', texte: 'Utilisez un plan de travail ou un mur pour moduler l’effort.' },
        { titre: '99. Équilibre unipodal', texte: 'Travaillez l’appui sur une jambe lors d’un geste quotidien.' },
        { titre: '100. Cercles d’épaules et posture neutre', texte: 'Relâchez les épaules après les appels prolongés et terminez par 5 respirations profondes.' },

        // 101–130 : 30 astuces supplémentaires en sport et fitness
        { titre: '101. Noter le RPE de chaque séance', texte: 'Notez l’effort perçu sur 10 pour mieux calibrer vos semaines.' },
        { titre: '102. Respecter l’amplitude complète sans rebond', texte: 'Évitez l’à-coup en bas du mouvement pour solliciter le muscle plutôt que l’élan.' },
        { titre: '103. Faire des pauses de 1–2 secondes en bas', texte: 'Marquer un temps d’arrêt élimine le rebond élastique et améliore le contrôle.' },
        { titre: '104. Travailler le tirage horizontal et vertical', texte: 'Équilibre l’avant des épaules et soutient la posture.' },
        { titre: '105. Renforcer les mollets et pieds', texte: 'Soutient la stabilité à la course, au saut et à la marche.' },
        { titre: '106. Intégrer des mouvements anti-extension', texte: 'Protège le bas du dos lors des mouvements d’abdominaux.' },
        { titre: '107. Progresser d’une variable à la fois', texte: 'N’augmentez pas en même temps poids, volume et vitesse.' },
        { titre: '108. Garder une marge à l’échec', texte: 'Évitez l’échec musculaire systématique sur toutes les séries.' },
        { titre: '109. Faire une activation fessière ciblée', texte: 'Utile avant squats, fentes ou course si vos fessiers s’effacent.' },
        { titre: '110. Varier les angles de travail', texte: 'Inclinaisons, prises et positions sollicitent les fibres sous différents angles.' },
        { titre: '111. Surveiller le rythme de progression des tendons', texte: 'Les tendons s’adaptent plus lentement que les muscles : patience et progressivité.' },
        { titre: '112. Hydrater avant d’avoir soif', texte: 'Une légère déshydratation fait monter la fréquence cardiaque et baisser l’endurance.' },
        { titre: '113. Prévoir un vêtement respirant et ajusté', texte: 'Évite les frottements et l’accumulation d’humidité.' },
        { titre: '114. Sécher ou changer de haut après l’effort', texte: 'Prévient le refroidissement rapide dans un endroit climatisé ou venteux.' },
        { titre: '115. Utiliser un chronomètre ou minuteur dédié', texte: 'Cadre les temps de repos et évite de s’éterniser sur l’écran.' },
        { titre: '116. Faire des gammes de course légères', texte: 'Montées de genoux, talons-fesses ou pas chassés dynamisent la foulée.' },
        { titre: '117. Travailler la souplesse de la chaîne postérieure', texte: 'Aide la mobilité du bassin et le confort lombaire.' },
        { titre: '118. Alterner séances longues et séances courtes', texte: 'Varie les durées pour s’adapter à votre emploi du temps et à vos filières énergétiques.' },
        { titre: '119. Faire un bilan tous les 6 à 8 semaines', texte: 'Comparez mesures, performances, énergie et plaisir.' },
        { titre: '120. Choisir des chaussures adaptées à l’activité', texte: 'Running, salle polyvalente, terrain ou sport en salle ont des besoins distincts.' },
        { titre: '121. Éviter de s’entraîner à jeun si mal toléré', texte: 'Testez selon votre ressenti et votre glycémie ; une petite collation peut aider.' },
        { titre: '122. Consommer des protéines après l’effort', texte: 'Favorise la réparation musculaire dans le cadre d’un apport journalier suffisant.' },
        { titre: '123. Garder un jour de récupération active', texte: 'Marche douce, mobilité légère ou vélo tranquille favorisent la circulation.' },
        { titre: '124. Noter ce qui génère de l’énergie', texte: 'Repérez les formats de séances qui vous motivent le plus sur la durée.' },
        { titre: '125. S’échauffer spécifiquement au geste du jour', texte: 'Reproduisez l’exercice à charge légère avant les séries de travail.' },
        { titre: '126. Contrôler le verrouillage articulaire', texte: 'Évitez de claquer les articulations en fin d’extension.' },
        { titre: '127. Maintenir la tête neutre', texte: 'Gardez le regard orienté selon le mouvement pour éviter de casser la nuque.' },
        { titre: '128. Faire des séances express de 20 minutes', texte: '4–5 mouvements complets bien exécutés suffisent pour entretenir le rythme.' },
        { titre: '129. S’accorder du temps de transition après le sport', texte: 'Douche, hydratation et repas léger aident à redescendre en régime.' },
        { titre: '130. Garder l’objectif de vitalité', texte: 'Faites du mouvement un allié durable de votre énergie et de votre humeur.' }
      ]
    },
    productivite: {
      titre: '⚡ Productivité & Organisation',
      liste: [
        // 1–100 : Priorisation, temps/rythme, captures/notes, environnement, décision/exécution, délégation/coordination, projets, habitudes, apprentissage, revue/pérennité
        { titre: '1. Les 3 priorités', texte: 'Listez chaque matin vos tâches capitales.' },
        { titre: '2. Pomodoro', texte: '25 min de focus, 5 min de pause.' },
        { titre: '3. 1 à 3 priorités (MIT)', texte: 'Définissez vos priorités du jour avant d’ouvrir vos messages.' },
        { titre: '4. Matrice d’Eisenhower', texte: 'Distinguez urgent et important.' },
        { titre: '5. Éliminer avant d’optimiser', texte: 'Supprimez ce qui n’a pas besoin d’être fait.' },
        { titre: '6. Verbes d’action concrets', texte: 'Formulez des actions précises (« envoyer le devis » vs « devis »).' },
        { titre: '7. Étapes de moins de 30 min', texte: 'Découpez les gros livrables en micro-étapes actionnables.' },
        { titre: '8. Critères du « fait »', texte: 'Définissez ce qu’est un livrable terminé avant de démarrer.' },
        { titre: '9. Sous-optimiser le faible impact', texte: 'Ne passez pas trop de temps sur des tâches à faible valeur.' },
        { titre: '10. Alignement trimestriel', texte: 'Reliez votre semaine à vos objectifs trimestriels.' },
        { titre: '11. Dire « non » ou « pas maintenant »', texte: 'Protégez votre périmètre face aux demandes non alignées.' },
        { titre: '12. Liste « plus tard »', texte: 'Gardez les idées non urgentes hors de votre vue immédiate.' },
        { titre: '13. Timeboxing', texte: 'Donnez un début et une fin à chaque bloc de travail.' },
        { titre: '14. Bloc profond (60–90 min)', texte: 'Protégez un créneau de concentration soutenue chaque jour.' },
        { titre: '15. Regrouper les tâches similaires', texte: 'Traitez appels, validations ou achats par lots.' },
        { titre: '16. Énergie vs difficulté', texte: 'Faites l’analytique au pic d’énergie et l’administratif en creux.' },
        { titre: '17. Tampons de 15–20 %', texte: 'Prévoyez de la marge entre deux rendez-vous ou étapes.' },
        { titre: '18. Minuteur anti-tunnel', texte: 'Évite de rester bloqué des heures sur le même point.' },
        { titre: '19. Heure de fin de journée', texte: 'Fixez une clôture pour préserver l’endurance.' },
        { titre: '20. Occupation vs avancement', texte: 'Mesurez ce qui avance vraiment, pas seulement le temps passé.' },
        { titre: '21. Éviter le multitâche', texte: 'Le coût de bascule dégrade la qualité et la vitesse.' },
        { titre: '22. Pauses respectées', texte: 'Les pauses entretiennent la lucidité.' },
        { titre: '23. Inbox unique', texte: 'Capturez tout hors de votre tête dans un point d’entrée unique.' },
        { titre: '24. Traitement à heures fixes', texte: 'Videz votre inbox à des créneaux précis, pas en continu.' },
        { titre: '25. Séparer notes, tâches, références', texte: 'Ne mélangez pas idées brutes, actions et documents de référence.' },
        { titre: '26. Modèles réutilisables', texte: 'Utilisez des canevas pour comptes rendus, briefs et checklists.' },
        { titre: '27. Lier notes et projets', texte: 'Conservez le contexte rattaché à chaque chantier.' },
        { titre: '28. Résumé en 3 puces', texte: 'Synthétisez en 3 points après une réunion ou lecture.' },
        { titre: '29. Archiver ce qui est fini', texte: 'Gardez l’espace actif centré sur le présent.' },
        { titre: '30. Système simple', texte: 'Évitez les organisations trop lourdes abandonnées en 2 semaines.' },
        { titre: '31. Carnet papier sans distraction', texte: 'Idéal pour schémas, brouillons et réunions.' },
        { titre: '32. Relecture du lundi matin', texte: 'Relisez vos objectifs en début de semaine.' },
        { titre: '33. Bureau prêt la veille', texte: 'Démarrez sans friction dès le matin.' },
        { titre: '34. Essentiel à portée de main', texte: 'Rangez le reste pour éviter l’encombrement.' },
        { titre: '35. Réduire le bruit visuel', texte: 'Allégez votre champ de vision pendant le travail de fond.' },
        { titre: '36. Téléphone à distance', texte: 'Éloignez-le pendant rédaction ou analyse.' },
        { titre: '37. Casque ou bouchons', texte: 'Isolez-vous du bruit ambiant quand nécessaire.' },
        { titre: '38. Air et lumière', texte: 'Aérez et éclairez correctement votre espace.' },
        { titre: '39. Un tiroir ou dossier/semaine', texte: 'Désencombrez progressivement.' },
        { titre: '40. Espace dédié', texte: 'Délimitez un lieu de travail si possible.' },
        { titre: '41. Post-it anti-parasite', texte: 'Notez les pensées parasites pour y revenir après le bloc.' },
        { titre: '42. Déconnexion de l’espace pro', texte: 'Marquez la coupure en fin de journée.' },
        { titre: '43. Règle des 2 minutes', texte: 'Faites immédiatement ce qui prend moins de 2 minutes.' },
        { titre: '44. Règle des 5 minutes', texte: 'Engagez-vous sur 5 minutes pour vaincre l’inertie.' },
        { titre: '45. Réduire les décisions triviales', texte: 'Standardisez routines, tenues ou repas types.' },
        { titre: '46. Deadline interne', texte: 'Fixez une échéance personnelle avant la date limite officielle.' },
        { titre: '47. Réversible vs irréversible', texte: 'Décidez vite quand c’est réversible ; soignez quand c’est durable.' },
        { titre: '48. Critère avant comparaison', texte: 'Fixez vos critères de choix pour éviter la paralysie d’analyse.' },
        { titre: '49. Revue pré-mortem', texte: 'Anticipez les blocages probables avant de lancer.' },
        { titre: '50. Finir avant d’ouvrir trop de fronts', texte: 'Clôturez ce qui est engagé avant de multiplier les chantiers.' },
        { titre: '51. Checklists critiques', texte: 'Sécurisez les séquences répétitives ou sensibles.' },
        { titre: '52. Noter le « prochain pas »', texte: 'Indiquez l’action suivante exacte avant de quitter un dossier.' },
        { titre: '53. Déléguer objectif et contexte', texte: 'Donnez le sens et le cadre, pas seulement une instruction brute.' },
        { titre: '54. Niveau d’autonomie clair', texte: 'Précisez si la personne propose, exécute puis valide ou informe.' },
        { titre: '55. Points courts plutôt que micro-management', texte: 'Suivez les jalons clés sans contrôler chaque détail.' },
        { titre: '56. Dossiers partagés structurés', texte: 'Appliquez une arborescence et un nommage homogènes.' },
        { titre: '57. Réunions utiles uniquement', texte: 'Pas de réunion sans ordre du jour ni décision attendue.' },
        { titre: '58. Formats courts (25 ou 50 min)', texte: 'Réduisez la durée par défaut des échanges.' },
        { titre: '59. Pré-lecture 24 h avant', texte: 'Partagez les éléments en amont pour gagner du temps en séance.' },
        { titre: '60. Propriétaire par action', texte: 'Assignez clairement qui fait quoi et pour quand.' },
        { titre: '61. Réponses modèles', texte: 'Capitalisez sur des trames pour les questions récurrentes.' },
        { titre: '62. Validation et remerciement', texte: 'Accusez réception et validez clairement les livrables.' },
        { titre: '63. Kanban simple', texte: 'Visualisez À faire / En cours / Fait.' },
        { titre: '64. Limiter le travail en cours (WIP)', texte: 'Moins de tâches simultanées = plus de fluidité.' },
        { titre: '65. Cibler le goulot d’étranglement', texte: 'Traitez le vrai frein avant d’ajouter des moyens.' },
        { titre: '66. Débrief après livraison', texte: 'Identifiez ce qui a marché et ce qu’il faut ajuster.' },
        { titre: '67. Journal des changements', texte: 'Tracez les modifications pour comprendre les impacts.' },
        { titre: '68. Indicateurs avancés', texte: 'Suivez les actions régulières en plus des résultats finaux.' },
        { titre: '69. Maîtriser le scope creep', texte: 'Réévaluez délai ou périmètre dès qu’une demande s’ajoute.' },
        { titre: '70. Jalons intermédiaires', texte: 'Marquez les étapes clés pour maintenir l’élan.' },
        { titre: '71. Versions intermédiaires classées', texte: 'Archivez proprement les brouillons pour éviter la confusion.' },
        { titre: '72. Revue hebdomadaire (20–30 min)', texte: 'Faites le bilan, vérifiez l’agenda et posez les priorités.' },
        { titre: '73. Ancrage d’habitude', texte: 'Accrochez une nouvelle habitude à une routine déjà installée.' },
        { titre: '74. Design de l’environnement', texte: 'Facilitez le bon choix et rendez le mauvais moins accessible.' },
        { titre: '75. Engagement ou binôme', texte: 'Partagez l’objectif ou appuyez-vous sur un binôme.' },
        { titre: '76. Journées moyennes acceptées', texte: 'La régularité sur 90 jours pèse plus qu’un jour parfait.' },
        { titre: '77. Identifier la vraie résistance', texte: 'Distinguez peur de mal faire, manque d’infos et fatigue.' },
        { titre: '78. Commencer par le plus simple si bloqué', texte: 'Créez de l’élan avec une étape facile puis attaquez le cœur.' },
        { titre: '79. Récompenser l’effort soutenu', texte: 'Valorisez la constance, pas seulement la perfection.' },
        { titre: '80. Ne pas réorganiser pour éviter de produire', texte: 'La mise en forme ne remplace pas l’exécution.' },
        { titre: '81. Kit de reprise', texte: 'Gardez une checklist simple pour relancer après pause ou maladie.' },
        { titre: '82. Réinitialiser sans drame', texte: 'Reprenez le fil immédiatement après un écart.' },
        { titre: '83. Apprendre sur un cas réel', texte: 'Appliquez immédiatement ce que vous étudiez.' },
        { titre: '84. Expliquer simplement', texte: 'Reformuler avec ses propres mots révèle les zones floues.' },
        { titre: '85. Révisions espacées', texte: 'Revenez sur un sujet dans le temps plutôt que tout d’un coup.' },
        { titre: '86. Une action par ressource', texte: 'Extrayez au moins une application concrète par livre ou vidéo.' },
        { titre: '87. Bibliothèque personnelle', texte: 'Constituez votre recueil de tableaux, ratios et scripts.' },
        { titre: '88. Feedback précis', texte: 'Demandez ce qui est flou, ambigu ou améliorable.' },
        { titre: '89. Garde-fou sur erreurs récurrentes', texte: 'Créez une règle ou vérification face aux fautes qui reviennent.' },
        { titre: '90. Sommeil = outil cognitif', texte: 'Protégez le repos pour la mémoire et la décision.' },
        { titre: '91. Temps libre non planifié', texte: 'Laissez des plages ouvertes pour la réflexion et la créativité.' },
        { titre: '92. Revue d’outils tous les 6 mois', texte: 'Éliminez ce qui alourdit ou fait doublon.' },
        { titre: '93. Revue mensuelle des engagements', texte: 'Vérifiez abonnements, promesses et charges récurrentes.' },
        { titre: '94. Fermer les boucles ouvertes', texte: 'Clôturez remboursements, réponses et rangements en suspens.' },
        { titre: '95. Simplifier les étapes inutiles', texte: 'Retirez toute étape qui n’apporte plus de valeur.' },
        { titre: '96. Anticiper les pics', texte: 'Préparez l’avance avant vacances, lancements ou clôtures.' },
        { titre: '97. Plan B sur dépendances clés', texte: 'Prévoyez une alternative pour les points critiques.' },
        { titre: '98. Décisions stratégiques datées', texte: 'Notez date, contexte et raison de vos choix importants.' },
        { titre: '99. Socle court et « liste d’arrêt »', texte: 'Gardez peu de règles et définissez ce que vous cessez de faire.' },
        { titre: '100. Exécuter à fond aujourd’hui', texte: 'Concentrez-vous sur l’essentiel du jour plutôt que dix pistes à moitié.' },

        // 101–130 : 30 astuces supplémentaires en productivité et organisation
        { titre: '101. Regrouper les validations en fin de bloc', texte: 'Évite d’interrompre le travail de production pour de petites approbations.' },
        { titre: '102. Écrire l’essentiel en tête de document', texte: 'Placez conclusion, statut et prochaine action tout en haut.' },
        { titre: '103. Utiliser la règle 80/20 sur vos tâches', texte: 'Identifiez les 20 % d’actions qui produisent l’essentiel des résultats.' },
        { titre: '104. Préparer la journée suivante en 5 minutes', texte: 'En fin de journée, notez les 1 à 3 priorités du lendemain.' },
        { titre: '105. Éviter les réunions « statut » longues', texte: 'Privilégiez un point écrit rapide et réservez le synchrone aux blocages et arbitrages.' },
        { titre: '106. Clarifier ce qui est hors périmètre', texte: 'Dire explicitement ce qui ne sera pas fait cette semaine évite les malentendus.' },
        { titre: '107. Mettre un cadre aux recherches exploratoires', texte: 'Fixez une durée max (ex. 20 min) pour ne pas dériver indéfiniment.' },
        { titre: '108. Standardiser les noms de réunions et docs', texte: 'Facilite la recherche et le classement partagé.' },
        { titre: '109. Traiter les décisions en attente', texte: 'Faites remonter les points bloqués avant qu’ils ne ralentissent toute la chaîne.' },
        { titre: '110. Garder une vue sur la semaine, pas seulement le jour', texte: 'Permet d’anticiper les charges lourdes et d’équilibrer les journées.' },
        { titre: '111. Éviter de juger une idée pendant le brainstorming', texte: 'Séparez génération d’idées et tri critique pour libérer la créativité.' },
        { titre: '112. Découper en livrables intermédiaires montrables', texte: 'Valider tôt sur une version simple réduit les allers-retours tardifs.' },
        { titre: '113. Protéger les créneaux de repas et pause', texte: 'Manger correctement et s’aérer évite la baisse de vigilance de l’après-midi.' },
        { titre: '114. Utiliser des rappels basés sur le contexte', texte: 'Associez un rappel à un lieu, un dossier ou un moment précis plutôt qu’au hasard.' },
        { titre: '115. Faire le tri des « peut-être »', texte: 'Beaucoup d’éléments gardés « au cas où » n’ont plus d’utilité réelle.' },
        { titre: '116. Garder un seul endroit pour les échéances', texte: 'Évite d’oublier un engagement noté sur un support isolé.' },
        { titre: '117. Structurer les briefs de manière uniforme', texte: 'Objectif, public/contexte, livrable attendu, contraintes et échéance.' },
        { titre: '118. Faire confiance à l’écrit pour les détails', texte: 'Libérez votre mémoire des chiffres, dates et instructions précises.' },
        { titre: '119. Ajuster le rythme selon la saison d’activité', texte: 'Calme relatif vs période de pointe : adaptez cadence et marges.' },
        { titre: '120. Éviter de surcharger le vendredi après-midi', texte: 'Privilégiez bilan, rangement et préparation de la semaine suivante.' },
        { titre: '121. Vérifier la clarté d’une consigne avant de la diffuser', texte: 'Une consigne ambiguë génère des questions et des reprises.' },
        { titre: '122. Regrouper les courses et démarches externes', texte: 'Optimise les déplacements et préserve les blocs de travail sur place.' },
        { titre: '123. Garder un espace d’archivage accessible', texte: 'Pouvoir retrouver un ancien dossier en 30 secondes évite de tout refaire.' },
        { titre: '124. Réduire la dette organisationnelle', texte: 'Corrigez un point de friction de méthode chaque semaine.' },
        { titre: '125. Fixer un rythme de revue sur les projets longs', texte: 'Un point régulier évite que les chantiers de fond ne passent à la trappe.' },
        { titre: '126. Savoir s’arrêter quand le rendement baisse', texte: 'Insister en état de saturation produit souvent des erreurs à corriger ensuite.' },
        { titre: '127. Partager l’avancement de façon concise', texte: 'Fait, en cours, blocages, prochaines étapes.' },
        { titre: '128. Éviter les faux urgents des autres', texte: 'Vérifiez si l’urgence vient d’un vrai enjeu ou d’un manque d’anticipation externe.' },
        { titre: '129. Garder une réserve de temps pour les imprévus', texte: 'Un planning rempli à 100 % casse dès le premier aléa.' },
        { titre: '130. Évaluer l’impact réel de chaque habitude', texte: 'Gardez ce qui allège votre charge et améliore vos résultats ; abandonnez le reste.' }
      ]
    }
  };

  const numerosUrgencesCameroun = [
    { titre: '🚨 Gendarmerie Nationale', numero: '113', description: 'Intervention et sécurité publique' },
    { titre: '🚒 Sapeurs-Pompiers (Secours)', numero: '118', description: 'Incendies, accidents et urgences vitales' },
    { titre: '🚑 SAMU (Urgences Médicales)', numero: '119', description: 'Assistance médicale d’urgence' },
    { titre: '👮 Police Secours', numero: '117', description: 'Sécurité et ordre public' }
  ];

  const [saisieMessage, setSaisieMessage] = useState('');
  const [messagesSupport, setMessagesSupport] = useState([
    { expediteur: 'bot', texte: '👋 Bonjour ! Posez votre question sur nos services (Tarifs, Boutique, Livraison). Nous vous répondons instantanément.' }
  ]);
  const chatFinRef = useRef(null);

  const questionsSondage = [
    { id: 'pays', question: '🌍 1/5. Dans quel pays vous situez-vous ?', type: 'CHOIX', options: ['Cameroun', 'Côte d’Ivoire', 'Sénégal', 'France', 'Autre'] },
    { id: 'ville', question: '🏙️ 2/5. Dans quelle ville résidez-vous ?', type: 'LIBRE' },
    { id: 'activite', question: '💼 3/5. Quel est votre type d’activité ?', type: 'CHOIX', options: ['Commerce', 'Livraison & Logistique', 'Services', 'Autre'] },
    { id: 'module_prefere', question: '⭐ 4/5. Quel module préférez-vous ?', type: 'CHOIX', options: ['Boutique & Caisse', 'Livraison & Flotte', 'Tontine', 'Logistique'] },
    { id: 'amelioration_libre', question: '💡 5/5. Une suggestion d’amélioration ?', type: 'LIBRE' }
  ];

  const questionsDivertissement = [
    { id: 'genre_tranche', question: '👤 1/4. Quelle est votre tranche d’âge ?', type: 'CHOIX', options: ['Moins de 25 ans', '25 - 40 ans', '41 - 60 ans', 'Plus de 60 ans'] },
    { id: 'musique', question: '🎵 2/4. Quel est votre style de musique favori ?', type: 'LIBRE' },
    { id: 'couleur', question: '🎨 3/4. Quelle est votre couleur préférée ?', type: 'CHOIX', options: ['🔴 Rouge & Noir', '🔵 Bleu', '🟢 Vert', '🟡 Jaune'] },
    { id: 'plat', question: '🍲 4/4. Quel est votre plat favori ?', type: 'LIBRE' }
  ];

  useEffect(() => {
    if (modalChatbotOuvert && modeChat === 'SUPPORT') {
      chatFinRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messagesSupport, modalChatbotOuvert, modeChat]);

  const retournerAccueilChat = () => {
    setModeChat('ACCUEIL');
    setCategorieAstuceActive(null);
  };

  const lancerModeAstuces = () => {
    setModeChat('ASTUCES');
    setCategorieAstuceActive(null);
  };

  const lancerModeSondage = () => {
    setModeChat('SONDAGE');
    setEtapeSondage(0);
    setResultatsSondage({});
  };

  const lancerModeDivertissement = () => {
    setModeChat('DIVERTISSEMENT');
    setEtapeDivertissement(0);
    setResultatsDivertissement({});
  };

  const lancerModeSupport = () => {
    setModeChat('SUPPORT');
  };

  const lancerModeNumerosUtiles = () => {
    setModeChat('NUMEROS_UTILES');
  };

  const lancerModeCartographie = () => {
    setModeChat('CARTOGRAPHIE');
  };

  const soumettreReponseSondage = (valeur) => {
    const qCourante = questionsSondage[etapeSondage];
    setResultatsSondage((prev) => ({ ...prev, [qCourante.id]: valeur }));
    if (etapeSondage + 1 < questionsSondage.length) {
      setEtapeSondage(etapeSondage + 1);
    } else {
      setModeChat('SONDAGE_VALIDE');
    }
  };

  const soumettreReponseDivertissement = (valeur) => {
    const dCourante = questionsDivertissement[etapeDivertissement];
    setResultatsDivertissement((prev) => ({ ...prev, [dCourante.id]: valeur }));
    if (etapeDivertissement + 1 < questionsDivertissement.length) {
      setEtapeDivertissement(etapeDivertissement + 1);
    } else {
      setModeChat('DIVERTISSEMENT_VALIDE');
    }
  };

  const soumettreMessageSupport = (e) => {
    e.preventDefault();
    if (!saisieMessage.trim()) return;
    const texteSaisi = saisieMessage;
    setSaisieMessage('');
    setMessagesSupport((prev) => [...prev, { expediteur: 'client', texte: texteSaisi }]);
    setTimeout(() => {
      let reponseBot = "Contactez notre service client par WhatsApp ou via le bouton d'appel en haut de page.";
      const texteMin = texteSaisi.toLowerCase();
      if (texteMin.includes('module') || texteMin.includes('service')) {
        reponseBot = "📦 **Nos modules :**\n1. Module Boutique & Caisse (✅)\n2. Module Livraison & Flotte (✅)\n3. Module Tontine & Épargne (En développement 🔒)\n4. Module Logistique (En développement 🔒)";
      } else if (texteMin.includes('prix') || texteMin.includes('tarif')) {
        reponseBot = "💰 Les options de diffusion publicitaire débutent à 300 XAF/jour.";
      }
      setMessagesSupport((prev) => [...prev, { expediteur: 'bot', texte: reponseBot }]);
    }, 800);
  };

  // Jamais pré-rempli avec l'email Super Admin par défaut : uniquement si explicitement connecté
  const [emailConnecte, setEmailConnecte] = useState('');
  const [roleUtilisateurConnecte, setRoleUtilisateurConnecte] = useState('');
  const [entrepriseActiveId, setEntrepriseActiveId] = useState(entrepriseId || '4TS-290136');

  useEffect(() => {
    if (entrepriseId) {
      setEntrepriseActiveId(entrepriseId);
    }
  }, [entrepriseId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (modeClientScan) {
      setEmailConnecte('');
      setRoleUtilisateurConnecte('CLIENT_QR');
      return;
    }

    const emailLocal = String(localStorage.getItem('emailConnecte') || '').trim();
    let emailDetecte = emailLocal;

    let roleDetecte = String(
      localStorage.getItem('roleConnecte') ||
      localStorage.getItem('role_connecte') ||
      localStorage.getItem('nom_role') ||
      ''
    ).trim().toUpperCase();

    const rawUser = localStorage.getItem('utilisateur_connecte');
    if (rawUser) {
      try {
        const parsedUser = JSON.parse(rawUser);
        const roleObj = String(parsedUser?.nom_role || parsedUser?.role || '')
          .trim()
          .toUpperCase();
        if (roleObj) roleDetecte = roleObj;
        if (!emailDetecte && parsedUser?.email) {
          emailDetecte = String(parsedUser.email).trim();
        }
      } catch (e) {}
    }

    setEmailConnecte(emailDetecte);
    setRoleUtilisateurConnecte(roleDetecte);
  }, [entrepriseId, modeClientScan]);

  useEffect(() => {
    if (modeClientScan) return;
    let actif = true;
    async function verifierRoleUtilisateurBase() {
      const emailNorm = String(emailConnecte || '').trim().toLowerCase();
      if (!emailNorm || emailNorm === SUPER_ADMIN_EMAIL || !entrepriseActiveId) return;

      try {
        const { data, error } = await supabase
          .from('utilisateurs')
          .select('nom_role, role')
          .eq('id_entreprise', entrepriseActiveId)
          .ilike('email', emailNorm)
          .maybeSingle();

        if (!actif || error || !data) return;
        const roleBase = String(data.nom_role || data.role || '').trim().toUpperCase();
        if (roleBase) {
          setRoleUtilisateurConnecte((prev) => prev || roleBase);
        }
      } catch (e) {}
    }

    verifierRoleUtilisateurBase();
    return () => {
      actif = false;
    };
  }, [emailConnecte, entrepriseActiveId, modeClientScan]);

  // Seul le compte Super Administrateur peut voir et utiliser « Configurer Liens »
  const emailActuel = String(emailConnecte || '').toLowerCase().trim();
  const roleActuelNorm = String(roleUtilisateurConnecte || '').toUpperCase().trim();
  const estSuperAdmin = !modeClientScan && emailActuel === SUPER_ADMIN_EMAIL;
  const estAdministrateurRole = !modeClientScan && roleActuelNorm === 'ADMINISTRATEUR';
  const peutGererAnnonces = estSuperAdmin || estAdministrateurRole;

  useEffect(() => {
    if (!estSuperAdmin && modalAdminReseauxOuvert) {
      setModalAdminReseauxOuvert(false);
    }
  }, [estSuperAdmin, modalAdminReseauxOuvert]);

  const [liensReseauxSociaux, setLiensReseauxSociaux] = useState(LIENS_PAR_DEFAUT);

  // Chargement en dur : priorité au cache local figé puis à Supabase (sans écraser par des valeurs vides)
  useEffect(() => {
    let actif = true;

    async function chargerLiensSecurises() {
      let liensLocaux = null;
      if (typeof window !== 'undefined') {
        const liensSauves =
          localStorage.getItem(`4ts_reseaux_sociaux_officiels_${entrepriseActiveId}`) ||
          localStorage.getItem('4ts_reseaux_sociaux_officiels');
        if (liensSauves) {
          try {
            const parsed = JSON.parse(liensSauves);
            if (parsed && typeof parsed === 'object') {
              liensLocaux = parsed;
              if (actif) {
                setLiensReseauxSociaux((prev) => ({ ...prev, ...parsed }));
              }
            }
          } catch (e) {}
        }
      }

      try {
        const { data, error } = await supabase
          .from('entreprises')
          .select('liens_reseaux')
          .eq('id_entreprise', entrepriseActiveId)
          .maybeSingle();

        if (!actif || error || !data?.liens_reseaux || typeof data.liens_reseaux !== 'object') {
          return;
        }

        const nettoyesDistants = Object.fromEntries(
          Object.entries(data.liens_reseaux).filter(([, val]) => typeof val === 'string' && val.trim() !== '')
        );

        const fusion = {
          ...LIENS_PAR_DEFAUT,
          ...nettoyesDistants,
          ...(liensLocaux || {})
        };

        setLiensReseauxSociaux(fusion);
      } catch (e) {
        console.warn("Chargement distant des liens réseaux indisponible, conservation des valeurs figées.");
      }
    }

    chargerLiensSecurises();
    return () => {
      actif = false;
    };
  }, [entrepriseActiveId]);

  const [fbInput, setFbInput] = useState('');
  const [tkInput, setTkInput] = useState('');
  const [ytInput, setYtInput] = useState('');
  const [instaInput, setInstaInput] = useState('');
  const [waInput, setWaInput] = useState('');
  const [telInput, setTelInput] = useState('');

  useEffect(() => {
    if (modalAdminReseauxOuvert && estSuperAdmin) {
      setFbInput(liensReseauxSociaux.facebook || '');
      setTkInput(liensReseauxSociaux.tiktok || '');
      setYtInput(liensReseauxSociaux.youtube || '');
      setInstaInput(liensReseauxSociaux.instagram || '');
      setWaInput(liensReseauxSociaux.whatsapp || '');
      setTelInput(liensReseauxSociaux.telephone || liensReseauxSociaux.whatsapp || '+237600000000');
    }
  }, [modalAdminReseauxOuvert, estSuperAdmin, liensReseauxSociaux]);

  const sauvegarderLiensReseaux = async (e) => {
    e.preventDefault();
    if (!estSuperAdmin) return;

    const whatsappPropre = waInput.trim() || LIENS_PAR_DEFAUT.whatsapp;
    const telephonePropre = telInput.trim() || whatsappPropre;

    const nouveauxLiens = {
      facebook: fbInput.trim() || LIENS_PAR_DEFAUT.facebook,
      tiktok: tkInput.trim() || LIENS_PAR_DEFAUT.tiktok,
      youtube: ytInput.trim() || LIENS_PAR_DEFAUT.youtube,
      instagram: instaInput.trim() || LIENS_PAR_DEFAUT.instagram,
      whatsapp: whatsappPropre,
      telephone: telephonePropre
    };

    setLiensReseauxSociaux(nouveauxLiens);
    setModalAdminReseauxOuvert(false);

    if (typeof window !== 'undefined') {
      localStorage.setItem(`4ts_reseaux_sociaux_officiels_${entrepriseActiveId}`, JSON.stringify(nouveauxLiens));
      localStorage.setItem('4ts_reseaux_sociaux_officiels', JSON.stringify(nouveauxLiens));
    }

    setModalAlerteMessage({
      titre: "SUCCÈS DE LA SYNCHRONISATION",
      texte: "✅ Contacts et liens réseaux figés et enregistrés avec succès !",
      succes: true
    });

    try {
      const { error } = await supabase
        .from('entreprises')
        .update({ liens_reseaux: nouveauxLiens })
        .eq('id_entreprise', entrepriseActiveId);

      if (error) throw error;
    } catch (err) {
      console.warn("Erreur sauvegarde Supabase liens :", err);
      setModalAlerteMessage({
        titre: "AVERTISSEMENT DE STOCKAGE",
        texte: "⚠️ Vos liens restent figés sur cet appareil. Vérifiez la colonne 'liens_reseaux' ou les droits RLS sur la table entreprises dans Supabase pour la synchronisation distante.",
        succes: false
      });
    }
  };

  const whatsappNumeroHref = (liensReseauxSociaux.whatsapp || LIENS_PAR_DEFAUT.whatsapp).replace(/[^0-9]/g, '');
  const telephoneAppelHref = (liensReseauxSociaux.telephone || liensReseauxSociaux.whatsapp || LIENS_PAR_DEFAUT.telephone).trim();
  const lienFacebookHref = liensReseauxSociaux.facebook || LIENS_PAR_DEFAUT.facebook;
  const lienTiktokHref = liensReseauxSociaux.tiktok || LIENS_PAR_DEFAUT.tiktok;
  const lienYoutubeHref = liensReseauxSociaux.youtube || LIENS_PAR_DEFAUT.youtube;

  const [titreAnnonce, setTitreAnnonce] = useState('');
  const [descAnnonce, setDescAnnonce] = useState('');
  const [badgeAnnonce, setBadgeAnnonce] = useState('PROMO OFFICIELLE');
  const [whatsappAnnonce, setWhatsappAnnonce] = useState('');
  const [facebookAnnonce, setFacebookAnnonce] = useState('');
  const [tiktokAnnonce, setTiktokAnnonce] = useState('');
  const [youtubeAnnonce, setYoutubeAnnonce] = useState('');
  const [dureeOption, setDureeOption] = useState('24');
  const [visuelPreview, setVisuelPreview] = useState(null);

  const reinitialiserFormulaireAnnonce = () => {
    setAnnonceEnEdition(null);
    setTitreAnnonce('');
    setDescAnnonce('');
    setBadgeAnnonce('PROMO OFFICIELLE');
    setWhatsappAnnonce('');
    setFacebookAnnonce('');
    setTiktokAnnonce('');
    setYoutubeAnnonce('');
    setDureeOption('24');
    setVisuelPreview(null);
  };

  const ouvrirCreationAnnonce = () => {
    setMenuOptionsAnnonceOuvert(false);
    reinitialiserFormulaireAnnonce();
    setBadgeAnnonce('ANNONCE SPONSORISÉE');
    setModalAnnonceOuvert(true);
  };

  const ouvrirModificationAnnonce = (annonce) => {
    setMenuOptionsAnnonceOuvert(false);
    if (!annonce) return;

    const estProprietaire = Boolean(
      annonce.entreprise_id &&
      String(annonce.entreprise_id).trim() === String(entrepriseActiveId || '').trim()
    );

    if (!estSuperAdmin && !estProprietaire) {
      setModalAlerteMessage({
        titre: 'MODIFICATION NON AUTORISÉE',
        texte: '🔒 Vous ne pouvez modifier que les annonces publiées par votre propre entreprise.',
        succes: false
      });
      return;
    }

    setAnnonceEnEdition(annonce);
    setTitreAnnonce(annonce.titre || '');
    setDescAnnonce(annonce.description || '');
    setBadgeAnnonce(annonce.badge || 'PROMO OFFICIELLE');
    setWhatsappAnnonce(annonce.whatsapp || '');
    setFacebookAnnonce(annonce.facebook || '');
    setTiktokAnnonce(annonce.tiktok || '');
    setYoutubeAnnonce(annonce.youtube || '');
    setDureeOption('24');
    setVisuelPreview(annonce.visuel || null);
    setModalAnnonceOuvert(true);
  };

  const executerSuppressionAnnonce = async (annonce) => {
    if (!annonce || !annonce.id) return;

    const anciennesBannieres = [...bannières];
    const ancienIndex = banniereIndex;

    setSuppressionEnCours(true);
    setBannières((prev) => {
      const restantes = prev.filter((item) => String(item.id) !== String(annonce.id));
      if (restantes.length === 0) {
        setBanniereIndex(0);
        return [banniereParDefaut];
      }
      setBanniereIndex((idxActuel) => Math.min(idxActuel, restantes.length - 1));
      return restantes;
    });

    setModalAlerteMessage({
      titre: 'ANNONCE SUPPRIMÉE',
      texte: '🗑️ Votre annonce a été supprimée.',
      succes: true
    });

    try {
      let requeteDelete = supabase.from('bannieres').delete().eq('id', annonce.id);
      if (!estSuperAdmin && annonce.entreprise_id) {
        requeteDelete = requeteDelete.eq('entreprise_id', annonce.entreprise_id);
      }

      const { data: deletedRows, error } = await requeteDelete.select();

      if (error) {
        throw error;
      }

      if (!Array.isArray(deletedRows) || deletedRows.length === 0) {
        throw new Error(
          "Aucune ligne supprimée dans Supabase (vérifiez les droits d'accès RLS sur DELETE de la table « bannieres »)."
        );
      }
    } catch (err) {
      console.warn("Erreur suppression annonce", err);
      setBannières(anciennesBannieres);
      setBanniereIndex(ancienIndex);

      const estRls =
        (typeof err?.message === 'string' && err.message.toLowerCase().includes('row-level security')) ||
        err?.code === '42501';

      const detailMessage = estRls
        ? "Accès refusé par la sécurité Supabase (RLS) sur la table « bannieres » pour la suppression."
        : err?.message || "Impossible de supprimer l'annonce pour le moment.";

      setModalAlerteMessage({
        titre: 'ERREUR DE SUPPRESSION',
        texte: `⚠️ ${detailMessage}`,
        succes: false
      });
    } finally {
      setSuppressionEnCours(false);
    }
  };

  const supprimerAnnonceProprietaire = (annonce) => {
    setMenuOptionsAnnonceOuvert(false);
    if (!annonce || !annonce.id) return;

    const estProprietaire = Boolean(
      annonce.entreprise_id &&
      String(annonce.entreprise_id).trim() === String(entrepriseActiveId || '').trim()
    );

    if (!estSuperAdmin && !estProprietaire) {
      setModalAlerteMessage({
        titre: 'SUPPRESSION NON AUTORISÉE',
        texte: '🔒 Vous ne pouvez supprimer que les annonces publiées par votre propre entreprise.',
        succes: false
      });
      return;
    }

    setEstEnPause(true);
    setModalConfirmationSuppression({
      annonce,
      titre: annonce.titre || 'Cette annonce'
    });
  };

  const calculerTarifAnnonce = () => {
    const heures = parseInt(dureeOption);
    let tarifBaseParJour = 300;
    let jours = heures / 24;
    if (jours < 1) jours = 1;
    let totalBrut = jours * tarifBaseParJour;
    let reduction = 0;
    if (jours >= 30) reduction = 0.10;
    else if (jours >= 7) reduction = 0.05;
    const totalFinal = Math.round(totalBrut * (1 - reduction));
    return { jours, totalBrut, reductionPercent: reduction * 100, totalFinal };
  };

  const infoTarif = calculerTarifAnnonce();

  const gererChangementVisuel = (e) => {
    const fichier = e.target.files?.[0];
    if (fichier) {
      const lecteur = new FileReader();
      lecteur.onloadend = () => setVisuelPreview(lecteur.result);
      lecteur.readAsDataURL(fichier);
    }
  };

  const banniereParDefaut = {
    id: 'default-ecosysteme',
    type: 'ECOSYSTEME',
    entreprise_id: null,
    titre: '🚀 4TS SUITE MANAGER : VOTRE ÉCOSYSTÈME GLOBAL',
    description: 'Pilotez l’ensemble de vos activités grâce à une suite complète : Module Boutique, Module Livraison, Module Logistique et Module Tontine intégrés.',
    couleur: 'from-slate-900 via-red-950 to-slate-950',
    badge: 'PROMO OFFICIELLE'
  };

  const [bannières, setBannières] = useState([banniereParDefaut]);

  const chargerBannièresSupabase = async (annoncePrioritaireId = null) => {
    try {
      const { data, error } = await supabase
        .from('bannieres')
        .select('*')
        .eq('is_active', true)
        .order('id', { ascending: false });

      if (error) {
        console.warn("Erreur chargement Supabase", error);
        return { ok: false, error, items: [] };
      }

      const maintenant = Date.now();
      const annoncesActives = (data || []).filter(
        (item) => !item.expire_at || Number(item.expire_at) > maintenant
      );

      if (annoncesActives.length > 0) {
        setBannières(annoncesActives);
        if (annoncePrioritaireId) {
          const indexTrouve = annoncesActives.findIndex((b) => String(b.id) === String(annoncePrioritaireId));
          setBanniereIndex(indexTrouve >= 0 ? indexTrouve : 0);
        } else {
          setBanniereIndex((prev) => Math.min(prev, annoncesActives.length - 1));
        }
      } else {
        setBannières([banniereParDefaut]);
        setBanniereIndex(0);
      }

      return { ok: true, count: annoncesActives.length, items: annoncesActives };
    } catch (err) {
      console.warn("Erreur chargement Supabase", err);
      return { ok: false, error: err, items: [] };
    }
  };

  useEffect(() => {
    chargerBannièresSupabase();
  }, []);

  useEffect(() => {
    if (estEnPause || menuOptionsAnnonceOuvert || modalConfirmationSuppression || modalAnnonceOuvert || bannières.length <= 1) return;
    const interval = setInterval(() => {
      setBanniereIndex((prev) => (prev + 1) % bannières.length);
    }, 4000);
    return () => clearInterval(interval);
  }, [bannières.length, estEnPause, menuOptionsAnnonceOuvert, modalConfirmationSuppression, modalAnnonceOuvert]);

  useEffect(() => {
    setMenuOptionsAnnonceOuvert(false);
  }, [banniereIndex]);

  const handleTouchStart = (e) => {
    setEstEnPause(true);
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchMove = (e) => {
    touchEndX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = () => {
    setEstEnPause(false);
    const distance = touchStartX.current - touchEndX.current;
    const minSwipeDistance = 50;

    if (Math.abs(distance) > minSwipeDistance) {
      if (distance > 0) {
        setBanniereIndex((prev) => (prev + 1) % bannières.length);
      } else {
        setBanniereIndex((prev) => (prev - 1 + bannières.length) % bannières.length);
      }
    }
  };

  const soumettreAnnonce = async (e) => {
    e.preventDefault();
    if (enregistrementEnCours) return;

    const titreNet = titreAnnonce.trim().toUpperCase();
    const descNet = descAnnonce.trim();

    if (!titreNet || !descNet) {
      setModalAlerteMessage({
        titre: 'CHAMPS REQUIS',
        texte: 'Veuillez remplir au moins le titre et la description de l’annonce.',
        succes: false
      });
      return;
    }

    const estModification = Boolean(annonceEnEdition && annonceEnEdition.id);
    const estProprietaireEdition = Boolean(
      annonceEnEdition &&
      annonceEnEdition.entreprise_id &&
      String(annonceEnEdition.entreprise_id).trim() === String(entrepriseActiveId || '').trim()
    );

    if (estModification && !estSuperAdmin && !estProprietaireEdition) {
      setModalAlerteMessage({
        titre: 'ACCÈS REFUSÉ',
        texte: '🔒 Cette annonce appartient à une autre entreprise : modification interdite.',
        succes: false
      });
      return;
    }

    const expirationMS = parseInt(dureeOption, 10) * 3600 * 1000;
    const expireAt = Date.now() + expirationMS;
    const anciennesBannieres = [...bannières];
    const ancienIndex = banniereIndex;

    setEnregistrementEnCours(true);

    try {
      if (estModification) {
        const expireAtMisAJour = annonceEnEdition.expire_at ?? expireAt;

        const miseAJourAnnonceDB = {
          titre: titreNet,
          description: descNet,
          badge: (badgeAnnonce || annonceEnEdition.badge || 'PROMO OFFICIELLE').trim(),
          visuel: visuelPreview || null,
          whatsapp: whatsappAnnonce.trim() || null,
          facebook: facebookAnnonce.trim() || null,
          tiktok: tiktokAnnonce.trim() || null,
          youtube: youtubeAnnonce.trim() || null,
          expire_at: expireAtMisAJour,
          is_active: true
        };

        setBannières((prev) =>
          prev.map((item) =>
            String(item.id) === String(annonceEnEdition.id)
              ? { ...item, ...miseAJourAnnonceDB }
              : item
          )
        );
        const indexCible = bannières.findIndex((item) => String(item.id) === String(annonceEnEdition.id));
        if (indexCible >= 0) {
          setBanniereIndex(indexCible);
        }

        const idCible = annonceEnEdition.id;
        setModalAnnonceOuvert(false);
        reinitialiserFormulaireAnnonce();

        setModalAlerteMessage({
          titre: 'ANNONCE MODIFIÉE AVEC SUCCÈS',
          texte: '✅ Votre annonce a été mise à jour instantanément.',
          succes: true
        });

        let requeteUpdate = supabase
          .from('bannieres')
          .update(miseAJourAnnonceDB)
          .eq('id', idCible);

        if (!estSuperAdmin && annonceEnEdition.entreprise_id) {
          requeteUpdate = requeteUpdate.eq('entreprise_id', annonceEnEdition.entreprise_id);
        }

        const { data: updatedData, error } = await requeteUpdate.select();

        if (error) {
          throw error;
        }

        if (Array.isArray(updatedData) && updatedData.length > 0) {
          const ligneConfirmee = updatedData[0];
          setBannières((prev) =>
            prev.map((item) =>
              String(item.id) === String(idCible) ? { ...item, ...ligneConfirmee } : item
            )
          );
        }

        return;
      }

      const nouvelleAnnonceDB = {
        type: 'ANNONCE_PERSO',
        entreprise_id: entrepriseActiveId,
        titre: titreNet,
        description: descNet,
        badge: (badgeAnnonce || 'ANNONCE SPONSORISÉE').trim(),
        couleur: 'from-amber-950 via-slate-900 to-red-950',
        visuel: visuelPreview || null,
        whatsapp: whatsappAnnonce.trim() || null,
        facebook: facebookAnnonce.trim() || null,
        tiktok: tiktokAnnonce.trim() || null,
        youtube: youtubeAnnonce.trim() || null,
        expire_at: expireAt,
        is_active: true
      };

      const tempId = `temp-${Date.now()}`;
      const annonceTemporaire = { id: tempId, ...nouvelleAnnonceDB };

      setBannières((prev) => [annonceTemporaire, ...prev]);
      setBanniereIndex(0);
      setModalAnnonceOuvert(false);
      reinitialiserFormulaireAnnonce();

      setModalAlerteMessage({
        titre: 'ANNONCE DIFFUSÉE AVEC SUCCÈS',
        texte: `✅ Annonce publiée instantanément ! Montant réglé : ${infoTarif.totalFinal} XAF.`,
        succes: true
      });

      const { data: insertedData, error } = await supabase
        .from('bannieres')
        .insert([nouvelleAnnonceDB])
        .select();

      if (error) {
        throw error;
      }

      const annonceInseree = Array.isArray(insertedData) ? insertedData[0] : insertedData;
      if (annonceInseree && annonceInseree.id) {
        setBannières((prev) =>
          prev.map((item) => (item.id === tempId ? annonceInseree : item))
        );
      }
    } catch (err) {
      console.warn("Erreur enregistrement annonce", err);
      setBannières(anciennesBannieres);
      setBanniereIndex(ancienIndex);

      const estRls =
        (typeof err?.message === 'string' && err.message.toLowerCase().includes('row-level security')) ||
        err?.code === '42501';

      let detailMessage = '';
      if (estRls) {
        detailMessage = "Accès refusé par la sécurité Supabase (RLS) sur la table « bannieres ». Vérifiez la politique d'insertion/modification dans Supabase ou votre session utilisateur.";
      } else if (err?.message) {
        detailMessage = err.message;
      } else if (err?.details) {
        detailMessage = err.details;
      } else {
        const serialized = JSON.stringify(err || {});
        detailMessage = serialized && serialized !== '{}'
          ? serialized
          : "Erreur réseau ou réponse Supabase vide ({}). Vérifiez la connexion à Supabase et la structure de la table « bannieres » (colonnes et RLS).";
      }

      setModalAlerteMessage({
        titre: 'ERREUR DE DIFFUSION',
        texte: `⚠️ Impossible d'enregistrer l'annonce : ${detailMessage}`,
        succes: false
      });
    } finally {
      setEnregistrementEnCours(false);
    }
  };

  const modulesFormation = [
    {
      id: 'boutique',
      nom: 'Module Boutique & Caisse',
      icone: '🛍️',
      statut: 'DISPONIBLE',
      description: 'Enregistrez vos ventes, gérez vos tickets de caisse, vos stocks et encaissez vos clients.',
      tutorielTexte: `1. Accédez au menu Ventes / Boutique.\n2. Sélectionnez vos articles dans le catalogue ou scannez-les.\n3. Validez le mode de règlement et éditez le ticket.`
    },
    {
      id: 'livraison',
      nom: 'Module Livraison & Flotte',
      icone: '🛵',
      statut: 'DISPONIBLE',
      description: 'Gérez vos livreurs, planifiez les tournées, suivez les colis en route.',
      tutorielTexte: `1. Créez vos tournées de livraison et affectez les livreurs.\n2. Suivez les encaissements terrain en temps réel.`
    },
    {
      id: 'tontine',
      nom: 'Module Tontine & Épargne',
      icone: '🤝',
      statut: 'EN_DEVELOPPEMENT',
      description: 'Gestion des cotisations, tours de rôle et suivi de caisses d’épargne communautaires.',
      tutorielTexte: `Ce module fait l'objet d'un développement approfondi pour garantir une sécurité irréprochable. Bientôt disponible !`
    },
    {
      id: 'logistique',
      nom: 'Module Logistique Avancée',
      icone: '🚛',
      statut: 'EN_DEVELOPPEMENT',
      description: 'Optimisation des entrainements logistiques, transits inter-villes et gestion de flotte.',
      tutorielTexte: `Le module Logistique Avancée intègre des algorithmes de routage et de gestion d'entrepôt complexes. Sortie prochaine.`
    }
  ];

  const banniereActuelle = bannières[banniereIndex] || bannières[0];
  const estBanniereParDefaut = Boolean(
    banniereActuelle && banniereActuelle.id === 'default-ecosysteme'
  );
  const estAnnonceEntreprise = Boolean(
    banniereActuelle &&
    banniereActuelle.type === 'ANNONCE_PERSO' &&
    banniereActuelle.entreprise_id
  );
  const estProprietaireAnnonce = Boolean(
    estAnnonceEntreprise &&
    String(banniereActuelle.entreprise_id).trim() === String(entrepriseActiveId || '').trim()
  );
  const peutAfficherBoutonOptionAnnonce = Boolean(
    !modeClientScan &&
    banniereActuelle &&
    !estBanniereParDefaut &&
    (estSuperAdmin || (peutGererAnnonces && estProprietaireAnnonce))
  );

  return (
    <div className="space-y-4 font-sans text-xs pb-16">

      {/* ================= 1. NOUS CONTACTER ================= */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-950 border border-blue-900/50 rounded-2xl p-4 sm:p-5 shadow-xl text-white flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="w-11 h-11 rounded-2xl bg-blue-600/30 border border-blue-400/40 flex items-center justify-center text-xl shrink-0 shadow-inner">
            🎧
          </div>
          <div>
            <h4 className="font-black uppercase text-xs sm:text-sm tracking-wide text-cyan-300">Nous Contacter</h4>
            <p className="text-[10px] text-slate-300 font-medium">Service client disponible pour tous par WhatsApp, appel ou Chatbot.</p>
          </div>
        </div>

        <div className="flex items-center justify-center sm:justify-end gap-2.5 w-full sm:w-auto flex-wrap shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-blue-900/50">
          <a
            href={`https://wa.me/${whatsappNumeroHref}`}
            target="_blank"
            rel="noopener noreferrer"
            title="WhatsApp"
            className="w-10 h-10 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl flex items-center justify-center shadow-lg transition transform hover:scale-110 shrink-0"
          >
            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
              <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01C17.18 3.03 14.69 2 12.04 2zM12.04 20.12c-1.42 0-2.8-.38-4.02-1.11l-.29-.17-3.03.8.81-2.95-.19-.31c-.79-1.25-1.21-2.71-1.21-4.22 0-4.41 3.59-8 8-8s8 3.59 8 8c0 2.14-.83 4.15-2.34 5.66-1.51 1.51-3.52 2.34-5.63 2.34zm4.41-5.96c-.24-.12-1.42-.7-1.64-.78-.22-.08-.38-.12-.54.12-.16.24-.62.78-.76.94-.14.16-.28.18-.52.06-.24-.12-1.01-.37-1.93-1.19-.71-.63-1.19-1.42-1.33-1.66-.14-.24-.01-.37.1-.49.1-.1.24-.28.36-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.54-1.31-.74-1.8-.2-.48-.4-.42-.54-.42h-.46c-.16 0-.42.06-.64.3-.22.24-.84.82-.84 2s.86 2.31.98 2.47c.12.16 1.69 2.58 4.1 3.62.58.25 1.03.4 1.38.51.58.18 1.11.16 1.53.1rem.47-.07 1.42-.58 1.62-1.14.2-.56.2-1.04.14-1.14-.06-.1-.22-.16-.46-.28z"/>
            </svg>
          </a>

          <a
            href={`tel:${telephoneAppelHref}`}
            title="Appeler"
            className="w-10 h-10 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl flex items-center justify-center shadow-lg transition transform hover:scale-110 shrink-0"
          >
            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
              <path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/>
            </svg>
          </a>

          <button
            onClick={() => { setModalChatbotOuvert(true); setModeChat('ACCUEIL'); }}
            className="bg-gradient-to-r from-amber-500 via-red-600 to-pink-600 hover:from-amber-600 hover:to-pink-700 text-white font-black px-4 py-3 rounded-xl text-[10.5px] uppercase shadow-2xl transition transform hover:scale-105 flex items-center gap-2 shrink-0 animate-bounce border-2 border-yellow-300"
          >
            <span className="text-base">🎁</span>
            <span>Ouvre Ton Cadeau Secret ! ✨</span>
          </button>
        </div>
      </div>

      {/* ================= 2. BANNIÈRE DÉFILANTE PRINCIPALE (TAILLE FIXE VERROUILLÉE) ================= */}
      <div
        onMouseEnter={() => setEstEnPause(true)}
        onMouseLeave={() => setEstEnPause(false)}
        onMouseDown={() => setEstEnPause(true)}
        onMouseUp={() => setEstEnPause(false)}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="relative w-full h-[215px] sm:h-[225px] overflow-hidden rounded-2xl shadow-xl border border-slate-800 bg-slate-950 text-white p-5 sm:p-6 transition-colors duration-700 select-none cursor-grab active:cursor-grabbing shrink-0"
      >
        <div className={`absolute inset-0 w-full h-full bg-gradient-to-r ${banniereActuelle?.couleur || 'from-slate-900 via-red-950 to-slate-950'} opacity-90 transition-all duration-700`}></div>

        {banniereActuelle?.visuel && (
          <div className="absolute inset-0 w-full h-full z-0 opacity-35 pointer-events-none overflow-hidden">
            <img
              src={banniereActuelle.visuel}
              alt="Visuel Annonce"
              className="w-full h-full object-cover object-center"
            />
          </div>
        )}

        <div className="relative z-10 flex flex-col justify-between h-full w-full overflow-hidden">
          <div className="flex justify-between items-center gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="bg-red-600 text-white text-[9px] font-black px-2.5 py-1 rounded-full uppercase tracking-wider shadow-md truncate">
                {banniereActuelle?.badge || 'INFO'} {(estEnPause || menuOptionsAnnonceOuvert || modalConfirmationSuppression) && '⏸️'}
              </span>

              {peutAfficherBoutonOptionAnnonce && (
                <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    disabled={suppressionEnCours}
                    onClick={() => {
                      setEstEnPause(true);
                      setMenuOptionsAnnonceOuvert((prev) => !prev);
                    }}
                    className="bg-slate-900/90 hover:bg-slate-800 text-amber-300 border border-amber-400/50 font-black px-2.5 py-1 rounded-full text-[9px] uppercase shadow-md transition flex items-center gap-1"
                  >
                    <span>⋮</span>
                    <span>{suppressionEnCours ? 'Suppression...' : 'Options'}</span>
                  </button>

                  {menuOptionsAnnonceOuvert && (
                    <div className="absolute left-0 mt-1.5 w-44 bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 py-1 z-30 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => ouvrirModificationAnnonce(banniereActuelle)}
                        className="w-full text-left px-3 py-2 hover:bg-amber-50 text-slate-900 flex items-center gap-2 transition"
                      >
                        <span>✏️</span>
                        <span>Modifier l'annonce</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => supprimerAnnonceProprietaire(banniereActuelle)}
                        className="w-full text-left px-3 py-2 hover:bg-red-50 text-red-600 flex items-center gap-2 border-t border-slate-100 transition"
                      >
                        <span>🗑️</span>
                        <span>Supprimer l'annonce</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex gap-1.5 shrink-0">
              {bannières.map((_, idx) => (
                <button
                  key={idx}
                  onClick={(e) => { e.stopPropagation(); setBanniereIndex(idx); }}
                  className={`h-2 rounded-full transition-all duration-300 ${idx === banniereIndex ? 'w-6 bg-white' : 'w-2 bg-white/40'}`}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1.5 overflow-hidden my-auto py-1">
            <h2 className="text-sm sm:text-base font-black uppercase tracking-wide drop-shadow-md line-clamp-1">
              {banniereActuelle?.titre}
            </h2>
            <p className="text-[11px] text-slate-200 font-medium max-w-2xl leading-relaxed line-clamp-2">
              {banniereActuelle?.description}
            </p>

            {(banniereActuelle?.whatsapp || banniereActuelle?.facebook || banniereActuelle?.tiktok || banniereActuelle?.youtube) && (
              <div className="pt-1 flex items-center gap-2 flex-nowrap overflow-x-auto no-scrollbar">
                {banniereActuelle?.whatsapp && (
                  <a href={`https://wa.me/${banniereActuelle.whatsapp.replace(/[^0-9]/g, '')}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="bg-emerald-600 text-white px-2.5 py-1 rounded-xl font-black text-[9.5px] shrink-0">💬 WhatsApp</a>
                )}
                {banniereActuelle?.facebook && (
                  <a href={banniereActuelle.facebook} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="bg-blue-600 text-white px-2.5 py-1 rounded-xl font-black text-[9.5px] shrink-0">f Facebook</a>
                )}
                {banniereActuelle?.tiktok && (
                  <a href={banniereActuelle.tiktok} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="bg-slate-900 text-white px-2.5 py-1 rounded-xl font-black text-[9.5px] shrink-0">tk TikTok</a>
                )}
                {banniereActuelle?.youtube && (
                  <a href={banniereActuelle.youtube} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="bg-red-600 text-white px-2.5 py-1 rounded-xl font-black text-[9.5px] shrink-0">▶ YouTube</a>
                )}
              </div>
            )}
          </div>

          <div className="pt-1 flex items-center justify-between gap-2 shrink-0">
            <span className="text-[9px] text-slate-300 font-bold italic truncate">💡 Glissez vers la gauche/droite ou maintenez pour faire pause.</span>
            {!modeClientScan && peutGererAnnonces && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); ouvrirCreationAnnonce(); }}
                className="bg-white hover:bg-slate-100 text-slate-950 font-black px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-lg sm:rounded-xl text-[9px] sm:text-[10px] uppercase shadow-lg transition shrink-0 whitespace-nowrap"
              >
                ✨ Diffuser mon annonce
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ================= 3. CENTRE DE FORMATION ================= */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <div className="flex items-center gap-2">
            <span className="text-lg">🎓</span>
            <div>
              <h3 className="font-black text-slate-900 uppercase text-xs">CENTRE DE FORMATION - GUIDE DES MODULES</h3>
              <p className="text-[9px] text-slate-500 font-bold">Accédez à nos plateformes officielles.</p>
            </div>
          </div>

          {/* BOUTON CONFIGURER LIENS : EXCLUSIVEMENT SUPER ADMIN */}
          {estSuperAdmin && (
            <button
              type="button"
              onClick={() => setModalAdminReseauxOuvert(true)}
              className="bg-amber-600 hover:bg-amber-700 text-white font-black px-3 py-1.5 rounded-xl text-[9.5px] uppercase shadow-md transition flex items-center gap-1.5"
            >
              <span>⚙️</span> Configurer Liens
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <a href={lienFacebookHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 hover:bg-blue-50 transition overflow-hidden">
            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-black shrink-0">f</div>
            <div className="min-w-0">
              <h4 className="font-black text-slate-900 uppercase text-[10px] truncate">Facebook</h4>
              <p className="text-[8px] text-slate-500 font-bold truncate">Publications</p>
            </div>
          </a>
          <a href={lienTiktokHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 transition overflow-hidden">
            <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center font-black shrink-0">tk</div>
            <div className="min-w-0">
              <h4 className="font-black text-slate-900 uppercase text-[10px] truncate">TikTok</h4>
              <p className="text-[8px] text-slate-500 font-bold truncate">Tutos express</p>
            </div>
          </a>
          <a href={lienYoutubeHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 hover:bg-red-50 transition overflow-hidden">
            <div className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center font-black shrink-0">▶</div>
            <div className="min-w-0">
              <h4 className="font-black text-slate-900 uppercase text-[10px] truncate">YouTube</h4>
              <p className="text-[8px] text-slate-500 font-bold truncate">Formations</p>
            </div>
          </a>
        </div>
      </div>

      {/* ================= 4. DÉCOUVREZ NOS MODULES ================= */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <div className="flex items-center gap-2">
            <span className="text-lg">📚</span>
            <h3 className="font-black text-slate-900 uppercase text-xs">DÉCOUVREZ NOS MODULES</h3>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {modulesFormation.map((mod) => {
            const estVerrouille = mod.statut === 'EN_DEVELOPPEMENT';
            return (
              <div
                key={mod.id}
                onClick={() => {
                  if (estVerrouille) {
                    setModalAlerteMessage({
                      titre: 'MODULE EN DÉVELOPPEMENT',
                      texte: `🔒 Le module "${mod.nom}" est actuellement en développement.`,
                      succes: false
                    });
                  } else {
                    setModuleSelectionne(mod);
                  }
                }}
                className={`p-3.5 rounded-xl border transition flex flex-col justify-between shadow-2xs relative overflow-hidden ${
                  estVerrouille
                    ? 'bg-slate-100 border-slate-300 opacity-80 cursor-not-allowed'
                    : 'bg-white border-slate-200 hover:border-orange-500 hover:bg-orange-50/30 cursor-pointer group'
                }`}
              >
                {estVerrouille && (
                  <div className="absolute top-2 right-2 bg-amber-500 text-white text-[7.5px] font-black px-2 py-0.5 rounded-full uppercase shadow-xs">
                    🔒 Bientôt
                  </div>
                )}
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-2xl">{mod.icone}</span>
                    {!estVerrouille && (
                      <span className="text-[8px] bg-slate-100 text-slate-700 font-extrabold px-2 py-0.5 rounded-full group-hover:bg-orange-600 group-hover:text-white transition">
                        Guide →
                      </span>
                    )}
                  </div>
                  <h4 className="font-black text-slate-900 uppercase text-xs">{mod.nom}</h4>
                  <p className="text-[9px] text-slate-600 leading-relaxed font-medium">{mod.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ================= 5. PIED DE PAGE : CGU ================= */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <span className="text-base">🛡️</span>
          <div>
            <h4 className="font-black text-slate-900 uppercase text-xs">Politique & Conditions Générales d’Utilisation</h4>
            <p className="text-[9px] text-slate-500 font-bold">Consultez les règles d’utilisation de 4TS.</p>
          </div>
        </div>
        <button
          onClick={() => setModalCguOuvert(true)}
          className="bg-slate-900 hover:bg-slate-800 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase shadow-md transition"
        >
          📖 Lire les CGU
        </button>
      </div>

      {/* ================= MODALE : CRÉATION / MODIFICATION D'ANNONCE ================= */}
      {!modeClientScan && modalAnnonceOuvert && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden space-y-4 p-5 max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h4 className="font-black text-slate-900 uppercase text-xs flex items-center gap-1.5">
                <span>📢</span> {annonceEnEdition ? "MODIFIER L'ANNONCE PUBLICITAIRE" : "CRÉER ET DIFFUSER UNE ANNONCE PUBLICITAIRE"}
              </h4>
              <button type="button" onClick={() => { setModalAnnonceOuvert(false); reinitialiserFormulaireAnnonce(); }} className="text-slate-400 font-bold">✕</button>
            </div>

            <form onSubmit={soumettreAnnonce} className="space-y-3 text-[10px] overflow-y-auto pr-1">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Titre de l'annonce *</label>
                <input
                  type="text"
                  value={titreAnnonce}
                  onChange={(e) => setTitreAnnonce(e.target.value.toUpperCase())}
                  placeholder="EX: PROMO EXCEPTIONNELLE..."
                  required
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-black text-slate-900 uppercase text-[10px]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Badge de l'annonce</label>
                <input
                  type="text"
                  value={badgeAnnonce}
                  onChange={(e) => setBadgeAnnonce(e.target.value.toUpperCase())}
                  placeholder="EX: PROMO OFFICIELLE"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 uppercase text-[10px]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Description détaillée *</label>
                <textarea
                  value={descAnnonce}
                  onChange={(e) => setDescAnnonce(e.target.value)}
                  placeholder="Présentez votre offre..."
                  rows="2"
                  required
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-medium text-slate-900 text-[10px]"
                ></textarea>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Lien WhatsApp</label>
                  <input type="text" value={whatsappAnnonce} onChange={(e) => setWhatsappAnnonce(e.target.value)} placeholder="+237..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Lien Facebook</label>
                  <input type="url" value={facebookAnnonce} onChange={(e) => setFacebookAnnonce(e.target.value)} placeholder="https://facebook.com/..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Lien TikTok</label>
                  <input type="url" value={tiktokAnnonce} onChange={(e) => setTiktokAnnonce(e.target.value)} placeholder="https://tiktok.com/@..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Lien YouTube</label>
                  <input type="url" value={youtubeAnnonce} onChange={(e) => setYoutubeAnnonce(e.target.value)} placeholder="https://youtube.com/..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block font-bold text-slate-700">Visuel de l'annonce (Photo)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={gererChangementVisuel}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-1.5 text-[9px] font-bold text-slate-900 file:mr-2 file:py-1 file:px-2 file:rounded-lg file:border-0 file:text-[9px] file:font-black file:bg-slate-800 file:text-white"
                />
                {visuelPreview && (
                  <div className="flex items-center justify-between bg-slate-100 border border-slate-200 rounded-xl p-2 gap-2">
                    <img src={visuelPreview} alt="Aperçu visuel" className="h-12 w-20 object-cover rounded-lg shrink-0" />
                    <button
                      type="button"
                      onClick={() => setVisuelPreview(null)}
                      className="text-red-600 hover:underline font-bold text-[9px] shrink-0"
                    >
                      Retirer le visuel
                    </button>
                  </div>
                )}
              </div>

              {!annonceEnEdition && (
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
                  <label className="block font-bold text-slate-700">⏱️ Durée de diffusion & Tarifs :</label>
                  <select
                    value={dureeOption}
                    onChange={(e) => setDureeOption(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]"
                  >
                    <option value="24">1 Jour (300 XAF)</option>
                    <option value="72">3 Jours (900 XAF)</option>
                    <option value="168">1 Semaine (Remise 5% → 1 995 XAF)</option>
                    <option value="720">1 Mois (Remise 10% → 8 100 XAF)</option>
                  </select>

                  <div className="flex justify-between items-center text-[10px] font-black pt-1 border-t border-slate-200">
                    <span className="text-slate-600">Montant total :</span>
                    <span className="text-emerald-700 text-xs">{infoTarif.totalFinal} XAF {infoTarif.reductionPercent > 0 && `(-${infoTarif.reductionPercent}%)`}</span>
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => { setModalAnnonceOuvert(false); reinitialiserFormulaireAnnonce(); }} className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-xl font-bold">Annuler</button>
                <button
                  type="submit"
                  disabled={enregistrementEnCours}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase shadow-md transition"
                >
                  {enregistrementEnCours
                    ? '⚡ Enregistrement...'
                    : annonceEnEdition
                      ? '💾 Enregistrer les modifications'
                      : '🚀 Payer et Diffuser'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODALE CADEAUX & ASTUCES SECRÈTES ================= */}
      {modalChatbotOuvert && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col h-[92vh] sm:h-[88vh]">

            {/* EN-TÊTE DE LA MODALE */}
            <div className="bg-slate-900 text-white p-4 flex justify-between items-center shrink-0 shadow-md">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-red-600 flex items-center justify-center text-xl shadow-lg">
                  🎁
                </div>
                <div>
                  <h4 className="font-black uppercase text-xs sm:text-sm tracking-wide text-amber-300">Cadeaux & Astuces Secrètes</h4>
                  <p className="text-[9px] text-slate-300 font-bold">Espace exclusif 4TS Suite Manager</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {modeChat !== 'ACCUEIL' && (
                  <button
                    onClick={retournerAccueilChat}
                    className="bg-slate-800 hover:bg-orange-600 text-white font-black text-[10px] px-3 py-2 rounded-xl uppercase transition shadow-md border border-slate-700 flex items-center gap-1"
                  >
                    <span>← Retour</span>
                  </button>
                )}
                <button onClick={() => setModalChatbotOuvert(false)} className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-red-600 text-slate-300 hover:text-white font-bold flex items-center justify-center transition">✕</button>
              </div>
            </div>

            {/* CORPS DE LA PAGE / NAVIGATION DYNAMIQUE */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50 text-xs">

              {modeChat === 'ACCUEIL' && (
                <div className="space-y-6 max-w-md mx-auto text-center pt-2">
                  <div className="bg-gradient-to-br from-amber-50 to-orange-50 border border-orange-200/60 p-4 rounded-2xl shadow-xs space-y-1.5">
                    <span className="text-2xl">✨</span>
                    <h3 className="font-black text-slate-900 uppercase text-sm">Bienvenue dans votre espace secret !</h3>
                    <p className="text-[11px] text-slate-700 font-medium leading-relaxed">
                      Sélectionnez une rubrique ci-dessous pour découvrir nos astuces, participer aux sondages et quiz, consulter la cartographie ou les numéros d'urgence :
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={lancerModeAstuces}
                      className="p-4 bg-white hover:bg-slate-900 hover:text-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm transition transform hover:scale-105 flex flex-col items-center text-center gap-2 group"
                    >
                      <span className="text-3xl">💡</span>
                      <span className="font-black uppercase text-xs group-hover:text-amber-400">Astuces Pro</span>
                      <span className="text-[9px] text-slate-500 group-hover:text-slate-300">Conseils exclusifs</span>
                    </button>

                    <button
                      onClick={lancerModeSondage}
                      className="p-4 bg-white hover:bg-slate-900 hover:text-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm transition transform hover:scale-105 flex flex-col items-center text-center gap-2 group"
                    >
                      <span className="text-3xl">📊</span>
                      <span className="font-black uppercase text-xs group-hover:text-amber-400">Sondage</span>
                      <span className="text-[9px] text-slate-500 group-hover:text-slate-300">Donnez votre avis</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <button
                      onClick={lancerModeDivertissement}
                      className="p-3 bg-white hover:bg-slate-900 hover:text-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm transition transform hover:scale-105 flex flex-col items-center text-center gap-1.5 group"
                    >
                      <span className="text-2xl">🎮</span>
                      <span className="font-black uppercase text-[10px] group-hover:text-amber-400 leading-tight">Quiz & Jeux</span>
                      <span className="text-[8px] text-slate-500 group-hover:text-slate-300">Détente</span>
                    </button>

                    <button
                      onClick={lancerModeSupport}
                      className="p-3 bg-white hover:bg-slate-900 hover:text-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm transition transform hover:scale-105 flex flex-col items-center text-center gap-1.5 group"
                    >
                      <span className="text-2xl">❓</span>
                      <span className="font-black uppercase text-[10px] group-hover:text-amber-400 leading-tight">Support Client</span>
                      <span className="text-[8px] text-slate-500 group-hover:text-slate-300">Assistance</span>
                    </button>

                    <button
                      onClick={lancerModeNumerosUtiles}
                      className="p-3 bg-white hover:bg-slate-900 hover:text-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm transition transform hover:scale-105 flex flex-col items-center text-center gap-1.5 group"
                    >
                      <span className="text-2xl">📞</span>
                      <span className="font-black uppercase text-[10px] group-hover:text-amber-400 leading-tight">Numéros Utiles</span>
                      <span className="text-[8px] text-slate-500 group-hover:text-slate-300">Cameroun</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={lancerModeCartographie}
                    className="w-full p-3.5 bg-white hover:bg-slate-900 hover:text-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm transition transform hover:scale-[1.02] flex items-center justify-between gap-3 group cursor-pointer"
                  >
                    <div className="flex items-center gap-3 text-left">
                      <span className="text-2xl">🗺️</span>
                      <div>
                        <div className="font-black uppercase text-xs group-hover:text-amber-400">
                          Cartographie du Cameroun
                        </div>
                        <div className="text-[9px] text-slate-500 group-hover:text-slate-300">
                          Accès gratuit en consultation
                        </div>
                      </div>
                    </div>
                    <span className="text-[9px] font-black uppercase px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 group-hover:bg-amber-400 group-hover:text-slate-950 shrink-0">
                      Consulter
                    </span>
                  </button>
                </div>
              )}

              {modeChat === 'CARTOGRAPHIE' && (
                <div className="space-y-3">
                  <div className="bg-amber-50 border border-amber-200 text-amber-900 px-3.5 py-2.5 rounded-xl text-[10px] font-bold flex items-center justify-between">
                    <span>🗺️ Cartographie du Cameroun (Accès gratuit)</span>
                    <span className="uppercase text-[9px] bg-amber-200/80 px-2 py-0.5 rounded">
                      Consultation
                    </span>
                  </div>
                  <GestionCartographieCameroun
                    entrepriseId={entrepriseActiveId}
                    userEmail=""
                    lectureSeule={true}
                  />
                </div>
              )}

              {modeChat === 'NUMEROS_UTILES' && (
                <div className="space-y-4 max-w-md mx-auto pt-2">
                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-1 mb-3">
                    <h3 className="font-black text-slate-900 uppercase text-xs flex items-center gap-2">
                      <span>🇨🇲</span> Numéros d'Urgence & Utiles au Cameroun
                    </h3>
                    <p className="text-[10px] text-slate-600 font-medium">Appelez directement en cas de besoin urgent :</p>
                  </div>

                  <div className="space-y-3">
                    {numerosUrgencesCameroun.map((item, idx) => (
                      <div key={idx} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <h4 className="font-black text-slate-900 text-xs uppercase">{item.titre}</h4>
                          <p className="text-[10px] text-slate-600 font-medium truncate">{item.description}</p>
                        </div>
                        <a
                          href={`tel:${item.numero}`}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-4 py-2.5 rounded-xl text-xs uppercase shadow-md transition shrink-0 flex items-center gap-1.5"
                        >
                          <span>📞</span> <span>{item.numero}</span>
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {modeChat === 'SONDAGE' && (
                <div className="space-y-4 max-w-md mx-auto pt-2">
                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                    <div className="flex justify-between items-center text-[10px] text-slate-500 font-bold uppercase border-b pb-2">
                      <span>Étape {etapeSondage + 1} sur {questionsSondage.length}</span>
                      <span>📊 Sondage Exclusif</span>
                    </div>

                    <h3 className="font-black text-slate-900 text-sm leading-snug">
                      {questionsSondage[etapeSondage].question}
                    </h3>

                    {questionsSondage[etapeSondage].type === 'CHOIX' ? (
                      <div className="space-y-2 pt-2">
                        {questionsSondage[etapeSondage].options.map((opt, i) => (
                          <button
                            key={i}
                            onClick={() => soumettreReponseSondage(opt)}
                            className="w-full text-left p-3.5 bg-slate-50 hover:bg-slate-900 hover:text-white border border-slate-200 rounded-xl font-bold text-slate-900 transition shadow-xs flex items-center justify-between group"
                          >
                            <span className="group-hover:text-white">{opt}</span>
                            <span className="text-orange-500 font-black group-hover:text-amber-400">➔</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const inputVal = e.target.elements.reponseLibre.value;
                          if (inputVal.trim()) soumettreReponseSondage(inputVal);
                        }}
                        className="space-y-3 pt-2"
                      >
                        <input
                          type="text"
                          name="reponseLibre"
                          placeholder="Tapez votre réponse ici..."
                          required
                          autoFocus
                          className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                        />
                        <button
                          type="submit"
                          className="w-full bg-slate-900 hover:bg-orange-600 text-white font-black py-3 rounded-xl uppercase text-xs shadow-md transition"
                        >
                          Valider et continuer ➔
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}

              {modeChat === 'SONDAGE_VALIDE' && (
                <div className="space-y-4 max-w-sm mx-auto text-center pt-10">
                  <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto text-3xl shadow-md">🎉</div>
                  <h3 className="font-black text-slate-900 uppercase text-base">Sondage validé avec succès !</h3>
                  <p className="text-xs text-slate-700 font-medium leading-relaxed">Merci pour votre participation active. Vos réponses nous aident à perfectionner continuellement notre écosystème.</p>
                  <button
                    onClick={retournerAccueilChat}
                    className="w-full bg-slate-900 hover:bg-orange-600 text-white font-black py-3 rounded-xl uppercase text-xs shadow-md transition mt-4"
                  >
                    Retourner au menu secret 🎁
                  </button>
                </div>
              )}

              {modeChat === 'DIVERTISSEMENT' && (
                <div className="space-y-4 max-w-md mx-auto pt-2">
                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                    <div className="flex justify-between items-center text-[10px] text-slate-500 font-bold uppercase border-b pb-2">
                      <span>Question {etapeDivertissement + 1} sur {questionsDivertissement.length}</span>
                      <span>🎮 Quiz & Détente</span>
                    </div>

                    <h3 className="font-black text-slate-900 text-sm leading-snug">
                      {questionsDivertissement[etapeDivertissement].question}
                    </h3>

                    {questionsDivertissement[etapeDivertissement].type === 'CHOIX' ? (
                      <div className="space-y-2 pt-2">
                        {questionsDivertissement[etapeDivertissement].options.map((opt, i) => (
                          <button
                            key={i}
                            onClick={() => soumettreReponseDivertissement(opt)}
                            className="w-full text-left p-3.5 bg-slate-50 hover:bg-slate-900 hover:text-white border border-slate-200 rounded-xl font-bold text-slate-900 transition shadow-xs flex items-center justify-between group"
                          >
                            <span className="group-hover:text-white">{opt}</span>
                            <span className="text-amber-500 font-black group-hover:text-amber-400">➔</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const inputVal = e.target.elements.reponseQuiz.value;
                          if (inputVal.trim()) soumettreReponseDivertissement(inputVal);
                        }}
                        className="space-y-3 pt-2"
                      >
                        <input
                          type="text"
                          name="reponseQuiz"
                          placeholder="Votre réponse..."
                          required
                          autoFocus
                          className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                        />
                        <button
                          type="submit"
                          className="w-full bg-slate-900 hover:bg-orange-600 text-white font-black py-3 rounded-xl uppercase text-xs shadow-md transition"
                        >
                          Étape suivante ➔
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}

              {modeChat === 'DIVERTISSEMENT_VALIDE' && (
                <div className="space-y-4 max-w-sm mx-auto text-center pt-10">
                  <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto text-3xl shadow-md">🌟</div>
                  <h3 className="font-black text-slate-900 uppercase text-base">Quiz terminé avec brio !</h3>
                  <p className="text-xs text-slate-700 font-medium leading-relaxed">Félicitations pour avoir complété ce quiz exclusif. Vous débloquez l'accès à nos astuces professionnelles !</p>
                  <button
                    onClick={lancerModeAstuces}
                    className="w-full bg-amber-600 hover:bg-amber-700 text-white font-black py-3 rounded-xl uppercase text-xs shadow-md transition mt-4"
                  >
                    Découvrir les Astuces Pro 💡
                  </button>
                </div>
              )}

              {modeChat === 'ASTUCES' && !categorieAstuceActive && (
                <div className="space-y-3 max-w-md mx-auto pt-2">
                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-1 mb-3">
                    <h3 className="font-black text-slate-900 uppercase text-xs">💡 Choisissez une thématique d'astuces :</h3>
                    <p className="text-[10px] text-slate-600 font-medium">Explorez nos guides pratiques et conseils d'experts.</p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {Object.keys(categoriesAstuces).map((cle) => {
                      const cat = categoriesAstuces[cle];
                      return (
                        <button
                          key={cle}
                          onClick={() => setCategorieAstuceActive(cle)}
                          className="p-3 bg-white hover:bg-slate-900 hover:text-white border border-slate-200 rounded-xl font-black text-[11px] uppercase text-slate-900 text-left transition shadow-2xs flex items-center justify-between group"
                        >
                          <span className="truncate group-hover:text-white">{cat.titre}</span>
                          <span className="text-slate-400 group-hover:text-amber-400">➔</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {modeChat === 'ASTUCES' && categorieAstuceActive && (
                <div className="space-y-4 max-w-md mx-auto pt-2">
                  <div className="flex items-center justify-between bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
                    <button
                      onClick={() => setCategorieAstuceActive(null)}
                      className="text-orange-600 font-black text-[11px] uppercase flex items-center gap-1 hover:underline"
                    >
                      <span>← Retour aux catégories</span>
                    </button>
                    <span className="font-black text-slate-900 uppercase text-[10px]">{categoriesAstuces[categorieAstuceActive].titre}</span>
                  </div>

                  <div className="space-y-3">
                    {categoriesAstuces[categorieAstuceActive].liste.map((astuce, idx) => (
                      <div key={idx} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-2">
                        <h4 className="font-black text-slate-900 text-xs uppercase text-amber-600">{astuce.titre}</h4>
                        <p className="text-xs text-slate-800 leading-relaxed font-medium">{astuce.texte}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {modeChat === 'SUPPORT' && (
                <div className="flex flex-col h-full space-y-3">
                  <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                    {messagesSupport.map((msg, idx) => (
                      <div key={idx} className={`flex flex-col ${msg.expediteur === 'client' ? 'items-end' : 'items-start'}`}>
                        <div className={`p-3.5 rounded-2xl whitespace-pre-line max-w-[90%] leading-relaxed ${msg.expediteur === 'client' ? 'bg-slate-900 text-white font-medium shadow-md' : 'bg-white text-slate-800 border border-slate-200 shadow-xs'}`}>
                          {msg.texte}
                        </div>
                      </div>
                    ))}
                    <div ref={chatFinRef} />
                  </div>

                  <form onSubmit={soumettreMessageSupport} className="pt-2 border-t border-slate-200 flex gap-2 shrink-0">
                    <input
                      type="text"
                      value={saisieMessage}
                      onChange={(e) => setSaisieMessage(e.target.value)}
                      placeholder="Posez votre question au support..."
                      className="flex-1 bg-white border border-slate-300 rounded-xl px-3.5 py-3 text-xs font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500 shadow-inner"
                    />
                    <button type="submit" className="bg-slate-900 hover:bg-slate-800 text-white font-black px-5 py-3 rounded-xl text-xs uppercase shadow-md transition">
                      Envoyer
                    </button>
                  </form>
                </div>
              )}

            </div>
          </div>
        </div>
      )}

      {/* ================= MODALE CONFIGURATION DES CONTACTS (SUPER ADMIN UNIQUEMENT) ================= */}
      {estSuperAdmin && modalAdminReseauxOuvert && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h4 className="font-black text-slate-900 uppercase text-xs">⚙️ CONFIGURATION DES CONTACTS & RÉSEAUX</h4>
              <button type="button" onClick={() => setModalAdminReseauxOuvert(false)} className="text-slate-400 font-bold">✕</button>
            </div>

            <form onSubmit={sauvegarderLiensReseaux} className="space-y-3 text-[10px] overflow-y-auto pr-1">
              <div>
                <label className="block font-bold text-slate-700 mb-1">WhatsApp</label>
                <input type="text" value={waInput} onChange={(e) => setWaInput(e.target.value)} className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" required />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Téléphone</label>
                <input type="text" value={telInput} onChange={(e) => setTelInput(e.target.value)} className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" required />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Lien Facebook</label>
                <input type="url" value={fbInput} onChange={(e) => setFbInput(e.target.value)} placeholder="https://www.facebook.com/..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Lien TikTok</label>
                <input type="url" value={tkInput} onChange={(e) => setTkInput(e.target.value)} placeholder="https://www.tiktok.com/@..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Lien YouTube</label>
                <input type="url" value={ytInput} onChange={(e) => setYtInput(e.target.value)} placeholder="https://www.youtube.com/..." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2 font-bold text-slate-900 text-[10px]" />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setModalAdminReseauxOuvert(false)} className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-xl font-bold">Annuler</button>
                <button type="submit" className="bg-amber-600 hover:bg-amber-700 text-white font-black px-4 py-2 rounded-xl uppercase shadow-md">Enregistrer & Figer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= JOLIE MODALE DE CONFIRMATION DE SUPPRESSION ================= */}
      {modalConfirmationSuppression && (
        <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in zoom-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <div className="w-11 h-11 rounded-xl bg-red-100 text-red-600 flex items-center justify-center text-xl shrink-0 shadow-xs">
                🗑️
              </div>
              <div>
                <h4 className="font-black text-slate-900 uppercase text-xs">CONFIRMER LA SUPPRESSION</h4>
                <p className="text-[9.5px] text-slate-500 font-bold truncate max-w-[260px]">
                  {modalConfirmationSuppression.titre}
                </p>
              </div>
            </div>

            <p className="text-[11px] text-slate-700 font-medium leading-relaxed">
              Voulez-vous vraiment supprimer définitivement cette annonce ? Cette action est irréversible.
            </p>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                disabled={suppressionEnCours}
                onClick={() => {
                  setModalConfirmationSuppression(null);
                  setEstEnPause(false);
                }}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-black px-4 py-2.5 rounded-xl text-[10px] uppercase transition"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={suppressionEnCours}
                onClick={async () => {
                  const cible = modalConfirmationSuppression.annonce;
                  setModalConfirmationSuppression(null);
                  setEstEnPause(false);
                  await executerSuppressionAnnonce(cible);
                }}
                className="bg-red-600 hover:bg-red-700 text-white font-black px-4 py-2.5 rounded-xl text-[10px] uppercase shadow-md transition flex items-center gap-1.5"
              >
                <span>🗑️</span>
                <span>{suppressionEnCours ? 'Suppression...' : 'Supprimer'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= JOLIE MODALE DE NOTIFICATION ================= */}
      {modalAlerteMessage && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0 ${modalAlerteMessage.succes ? 'bg-emerald-100 text-emerald-600' : 'bg-amber-100 text-amber-600'}`}>
                {modalAlerteMessage.succes ? '🎉' : '💡'}
              </div>
              <h4 className="font-black text-slate-900 uppercase text-xs">{modalAlerteMessage.titre}</h4>
            </div>

            <p className="text-[11px] text-slate-700 font-medium leading-relaxed">
              {modalAlerteMessage.texte}
            </p>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setModalAlerteMessage(null)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-black px-5 py-2.5 rounded-xl text-[10px] uppercase shadow-md transition"
              >
                Compris
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Guide Modules */}
      {moduleSelectionne && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-5 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="text-2xl">{moduleSelectionne.icone}</span>
                <h4 className="font-black text-slate-900 uppercase text-xs">Guide : {moduleSelectionne.nom}</h4>
              </div>
              <button onClick={() => setModuleSelectionne(null)} className="text-slate-400 font-bold">✕</button>
            </div>
            <div className="space-y-3 text-[10px]">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <p className="font-bold text-slate-700 whitespace-pre-line leading-relaxed">{moduleSelectionne.tutorielTexte}</p>
              </div>
            </div>
            <div className="pt-2 flex justify-end">
              <button onClick={() => setModuleSelectionne(null)} className="bg-slate-900 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase shadow-md">Fermer</button>
            </div>
          </div>
        </div>
      )}

      {/* Modale CGU */}
      {modalCguOuvert && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden space-y-4 p-5 max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h4 className="font-black text-slate-900 uppercase text-xs">🛡️ CONDITIONS GÉNÉRALES D’UTILISATION</h4>
              <button onClick={() => setModalCguOuvert(false)} className="text-slate-400 font-bold">✕</button>
            </div>
            <div className="space-y-3 text-[10px] text-slate-700 overflow-y-auto pr-2 leading-relaxed font-medium">
              <p>4TS Suite Manager est une solution logicielle modulaire conçue pour la gestion commerciale, la comptabilité, le suivi des stocks, la caisse boutique, la logistique, la tontine et la gestion des flottes de livraison.</p>
            </div>
            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <button onClick={() => setModalCguOuvert(false)} className="bg-slate-900 text-white font-black px-4 py-2 rounded-xl text-[10px] uppercase shadow-md">Fermer</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}