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
        { titre: '1. Mise en place', texte: 'Préparez tous vos ingrédients avant de cuisiner.' },
        { titre: '2. Assaisonnement', texte: 'Salez par petites touches en goûtant régulièrement.' }
      ]
    },
    finances: {
      titre: '💰 Finances & Épargne',
      liste: [
        { titre: '1. Règle 50/30/20', texte: 'Besoins, envies et épargne.' },
        { titre: '2. Épargne de précaution', texte: 'Gardez 3 mois de dépenses de côté.' }
      ]
    },
    technologie: {
      titre: '💻 Technologie & Numérique',
      liste: [
        { titre: '1. Mises à jour', texte: 'Installez toujours les correctifs de sécurité.' },
        { titre: '2. Mots de passe', texte: 'Utilisez des clés robustes et uniques.' }
      ]
    },
    sport: {
      titre: '⚽ Sport & Fitness',
      liste: [
        { titre: '1. Échauffement', texte: '10 minutes de mobilisation articulaire.' },
        { titre: '2. Régularité', texte: 'Mieux vaut 3 séances modérées par semaine.' }
      ]
    },
    productivite: {
      titre: '⚡ Productivité & Organisation',
      liste: [
        { titre: '1. Les 3 priorités', texte: 'Listez chaque matin vos tâches capitales.' },
        { titre: '2. Pomodoro', texte: '25 min de focus, 5 min de pause.' }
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