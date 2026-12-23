import type { LanguageMode, PersonalityMode, RobotEmotion } from '../types/robot.ts';

type TargetLanguage = Exclude<LanguageMode, 'auto'>;

export interface TopicReply {
  reply: string;
  emotion: RobotEmotion;
}

interface LocalizedByPersonality {
  friendly: string;
  funny: string;
  teacher: string;
  professional: string;
}

interface TopicEntry {
  id: string;
  names: Record<TargetLanguage, string>;
  pattern: RegExp;
  responses: Record<TargetLanguage, LocalizedByPersonality>;
}

const TOPICS: TopicEntry[] = [
  {
    id: 'machine_learning',
    names: {
      english: 'Machine Learning',
      tanglish: 'Machine Learning',
      tamil: 'இயந்திர கற்றல் (Machine Learning)',
    },
    pattern: /\b(machine\s*learning|ml)\b|இயந்திர\s*கற்றல்/i,
    responses: {
      english: {
        friendly:
          'Machine Learning is how computers learn from examples and data to make smart predictions on their own, just like getting better at a game by practicing!',
        funny:
          'Machine Learning is basically teaching a computer by showing it thousands of cat photos until it finally stops calling a toaster a cat! No magic wand needed, just lots of data.',
        teacher:
          'In Machine Learning, Step 1: Instead of writing a rule for every situation, we feed a computer many labeled examples. Step 2: The model finds patterns in those examples and uses them to predict new answers. Example: After seeing thousands of spam and real emails, your inbox learns to filter spam automatically.',
        professional:
          'Machine Learning is a core branch of Artificial Intelligence in which algorithms identify statistical patterns in historical data to make predictions or decisions without explicit step-by-step programming. Common paradigms include supervised, unsupervised, and reinforcement learning, widely used in recommendation systems, forecasting, and fraud detection.',
      },
      tanglish: {
        friendly:
          'Machine Learning na computers neraya examples matrum data paarthu thaanaave kathukkara technology! Namma practice panni oru game-la improve aagura madhiri dhaan.',
        funny:
          'Machine Learning na computer-ku 1000 cat photo kaati, adhu toaster-ah poonai nu sollama correct-ah guess panna kathukodukkara smart training dhaan!',
        teacher:
          'Machine Learning-la, Step 1: Ellathukkum manual rules ezhudhaama, computer-ku neraya examples kuduppom. Step 2: Adhu patterns kandupidichu pudhu data-ku answer sollum. Example: Spam emails neraya paathadhum, unga mail app automatic-ah spam-ah pirikkum.',
        professional:
          'Machine Learning enbadhu Artificial Intelligence-in mukkiya pirivu aagum. Idhil algorithms pazhaya data-vil ulla patterns-ai aaraaindhu, puthiya data-vukku sariyana predictions alladhu mudivugalai edukkindrana.',
      },
      tamil: {
        friendly:
          'இயந்திர கற்றல் (Machine Learning) என்பது கணினிகள் நிறைய உதாரணங்கள் மற்றும் தரவுகளிலிருந்து தானாகவே கற்றுக்கொண்டு முடிவுகளை எடுக்கும் தொழில்நுட்பம் ஆகும்.',
        funny:
          'இயந்திர கற்றல் என்றால் கணினிக்கு ஆயிரம் பூனைப் படங்களைக் காட்டி, கடைசியில் அது டோஸ்டரைப் பூனை என்று சொல்லாமல் சரியாகக் கண்டுபிடிக்கப் பழக்குவது தான்!',
        teacher:
          'இயந்திர கற்றல் (Machine Learning): படி 1: ஒவ்வொரு விதியையும் மனிதர்கள் எழுதாமல், கணினிக்கு நிறைய உதாரணத் தரவுகளைக் கொடுக்கிறோம். படி 2: கணினி அவற்றில் உள்ள வடிவங்களைக் கற்று புதிய கேள்விகளுக்குப் பதில் தருகிறது. உதாரணம்: பழைய மின்னஞ்சல்களைப் பார்த்து Spam மெயில்களைத் தானாகப் பிரிப்பது.',
        professional:
          'இயந்திர கற்றல் (Machine Learning) என்பது செயற்கை நுண்ணறிவின் முக்கியப் பிரிவாகும். இதில் வழிமுறைகள் வரலாற்றுத் தரவுகளிலுள்ள வடிவங்களைப் பகுப்பாய்வு செய்து, நேரடி நிரலாக்கம் இன்றி கணிப்புகளையும் முடிவுகளையும் வழங்குகின்றன.',
      },
    },
  },
  {
    id: 'deep_learning',
    names: {
      english: 'Deep Learning',
      tanglish: 'Deep Learning',
      tamil: 'ஆழமான கற்றல் (Deep Learning)',
    },
    pattern: /\b(deep\s*learning|neural\s*networks?|cnn|rnn|transformers?)\b|ஆழமான\s*கற்றல்/i,
    responses: {
      english: {
        friendly:
          'Deep Learning uses layered artificial neural networks inspired by the human brain so computers can understand speech, photos, and complex patterns!',
        funny:
          'Deep Learning is when Machine Learning goes to the gym and adds dozens of brain-like layers—so now computers can recognize your face even with messy morning hair!',
        teacher:
          'Step 1: Deep Learning connects many layers of simple math units called artificial neurons. Step 2: Early layers spot basic edges or sounds, while deeper layers combine them into full objects or words. Example: Voice assistants use deep learning to turn spoken audio into text.',
        professional:
          'Deep Learning is a specialized subset of Machine Learning built on multi-layered artificial neural networks. Each successive layer extracts higher-level abstractions from raw input, enabling high accuracy in computer vision, speech recognition, and natural language processing.',
      },
      tanglish: {
        friendly:
          'Deep Learning na human brain madhiri multi-layer neural networks use panni, photos, voice, matrum text-ah romba deep-ah purinjikkara AI technology!',
        funny:
          'Deep Learning na Machine Learning extra layers pottu gym pona madhiri! Morning messy hair-oda irundhaalum phone face unlock unga face-ah kandupidichidum!',
        teacher:
          'Step 1: Artificial neurons-ah neraya layers-ah connect pannuvom. Step 2: First layers chinna lines illa sounds-ah paakkum, deeper layers full word illa face-ah purinjikkum. Example: Voice typing app unga pecha text-ah maathuradhu Deep Learning dhaan.',
        professional:
          'Deep Learning enbadhu Machine Learning-in oru sirappu pirivu aagum. Idhu multi-layered neural networks moolam image recognition, speech processing, matrum natural language understanding-il uyar thiranai tharugiradhu.',
      },
      tamil: {
        friendly:
          'ஆழமான கற்றல் (Deep Learning) என்பது மனித மூளையைப் போன்ற பல அடுக்கு நரம்பியல் வலைப்பின்னல்களைப் பயன்படுத்திப் படம், குரல் மற்றும் மொழியைப் புரிந்துகொள்ளும் தொழில்நுட்பம் ஆகும்.',
        funny:
          'ஆழமான கற்றல் என்றால் கணினி பல அடுக்கு மூளையைப் போட்டுக்கொள்வது போல! காலையில் தலை கலைந்திருந்தாலும் உங்கள் முகத்தை போன் சரியாக அடையாளம் கண்டுவிடும்!',
        teacher:
          'படி 1: பல அடுக்கு செயற்கை நரம்பியல் செல்களை இணைக்கிறோம். படி 2: முதல் அடுக்குகள் கோடுகள் அல்லது ஒலிகளைப் பார்க்கும், ஆழமான அடுக்குகள் முழுப் படம் அல்லது வார்த்தையைப் புரிந்துகொள்ளும். உதாரணம்: குரலை எழுத்தாக மாற்றும் செயலி.',
        professional:
          'ஆழமான கற்றல் (Deep Learning) என்பது பல அடுக்கு செயற்கை நரம்பியல் வலைப்பின்னல்களை அடிப்படையாகக் கொண்ட இயந்திர கற்றல் பிரிவாகும். இது கணினிப் பார்வை, பேச்சுணர்வு மற்றும் இயற்கை மொழி செயலாக்கத்தில் துல்லியமான முடிவுகளை வழங்குகிறது.',
      },
    },
  },
  {
    id: 'ai',
    names: {
      english: 'Artificial Intelligence',
      tanglish: 'Artificial Intelligence (AI)',
      tamil: 'செயற்கை நுண்ணறிவு (AI)',
    },
    pattern: /\b(artificial\s*intelligence|ai)\b|ai\s+na\s+enna|செயற்கை\s*நுண்ணறிவு/i,
    responses: {
      english: {
        friendly:
          'AI stands for Artificial Intelligence, which helps computers learn patterns, understand language, and solve everyday problems alongside humans!',
        funny:
          'AI stands for Artificial Intelligence—basically teaching computers to think, chat, and power cool robots like me without needing a single cup of coffee!',
        teacher:
          'Step 1: AI means building computer systems that can perform tasks usually needing human smarts, like understanding words or spotting patterns. Step 2: Modern AI learns from examples rather than following rigid scripts. Example: When a map app predicts traffic and picks a faster route, that is AI helping you!',
        professional:
          'Artificial Intelligence is the discipline of computer science dedicated to engineering systems capable of reasoning, learning from data, understanding language, and making goal-directed decisions across domains such as healthcare, software, and automation.',
      },
      tanglish: {
        friendly:
          'AI na Artificial Intelligence! Computers manushanga madhiri kathukittu, language purinjikittu, namma daily problems solve panna help panra smart technology dhaan AI.',
        funny:
          'AI na Artificial Intelligence! Simple-ah sonna, computer-ku coffee illamaye smart-ah yosikka kathukodukkara magic dhaan AI!',
        teacher:
          'Step 1: AI na human intelligence thevaipadra tasks-ah computers seiyura technology. Step 2: Adhu examples-la irundhu kathukittu pudhu situations-ku answer sollum. Example: Map app traffic guess panni fast route kaaturadhu AI dhaan!',
        professional:
          'Artificial Intelligence (AI) enbadhu computers data-vai analyze seidhu, patterns kathukondu, language understanding matrum decision-making pondra seyalgalai seiyya udhavum computer science thurai aagum.',
      },
      tamil: {
        friendly:
          'செயற்கை நுண்ணறிவு (AI) என்பது மனிதர்களைப் போல கற்றுக்கொண்டு, மொழியைப் புரிந்து, சிக்கல்களைத் தீர்க்க உதவும் கணினி தொழில்நுட்பம் ஆகும்.',
        funny:
          'AI என்றால் செயற்கை நுண்ணறிவு! சுருக்கமாகச் சொன்னால், கணினிகளுக்கு காபி குடிக்காமலேயே என் மாதிரி யோசிக்கும் திறனைக் கொடுப்பது தான்!',
        teacher:
          'படி 1: மனித அறிவு தேவைப்படும் பணிகளை கணினிகள் செய்யும் தொழில்நுட்பமே AI. படி 2: அது தரவுகளிலிருந்து கற்று புதிய கேள்விகளுக்குப் பதில் தரும். உதாரணம்: போக்குவரத்து நெரிசலைக் கணித்து விரைவான வழியைக் காட்டும் வரைபட செயலி.',
        professional:
          'செயற்கை நுண்ணறிவு (AI) என்பது தரவுகளைப் பகுப்பாய்வு செய்து, கற்றுக்கொண்டு, மனித அறிவாற்றல் சார்ந்த பணிகளை நம்பகத்தன்மையுடன் நிறைவேற்றும் கணினி அறிவியல் துறையாகும்.',
      },
    },
  },
  {
    id: 'python',
    names: {
      english: 'Python',
      tanglish: 'Python',
      tamil: 'பைதான் (Python)',
    },
    pattern: /\bpython\b|பைதான்/i,
    responses: {
      english: {
        friendly:
          'Python is a super popular, beginner-friendly programming language known for clean, readable code! People use it for AI, websites, automation, and data science.',
        funny:
          'Python is a coding language named after a comedy show, not the snake—which explains why developers smile so much instead of fighting curly braces all day!',
        teacher:
          'Step 1: Python is a high-level programming language whose code reads almost like plain English, using indentation instead of messy brackets. Step 2: You can run small scripts right away to automate tasks or build AI models. Example: Writing print("Hello MAX") is a complete working Python program in one line!',
        professional:
          'Python is a high-level, interpreted programming language designed for code readability and rapid development. Backed by an extensive ecosystem including NumPy, PyTorch, and FastAPI, it is a primary standard for data science, Artificial Intelligence, backend services, and scripting.',
      },
      tanglish: {
        friendly:
          'Python oru romba famous, beginner-friendly programming language! Idhu read panna romba easy-ah irukkum, AI, data science, web apps, automation ellathukkum use panranga.',
        funny:
          'Python paambu illa, aana semicolon matrum curly bracket tension illama programmers-ah santhoshama vaikkira super coding language!',
        teacher:
          'Step 1: Python code plain English madhiri clean-ah irukkum, indentation use panni blocks pirikkum. Step 2: Chinna programs-la irundhu periya AI models varaikkum build pannalam. Example: print("Vanakkam") nu oru line ezhudhinaale Python-la first program ready!',
        professional:
          'Python enbadhu code readability matrum rapid development-kaga uruvakkappatta high-level interpreted programming language aagum. Data science, Artificial Intelligence, backend APIs, matrum automation thuraigalil idhu mukkiya idam pidikkiradhu.',
      },
      tamil: {
        friendly:
          'பைதான் (Python) என்பது எளிதாகப் படிக்கவும் கற்றுக்கொள்ளவும் கூடிய பிரபலமான நிரலாக்க மொழி! AI, தரவு அறிவியல், இணையதளம் மற்றும் ஆட்டோமேஷன் ஆகியவற்றில் இது அதிகம் பயன்படுகிறது.',
        funny:
          'பைதான் என்பது பாம்பு பெயரில் இருந்தாலும் பயமுறுத்தாத நிரலாக்க மொழி! கடினமான அடைப்புக்குறிகள் இல்லாமல் புரோகிராமர்களைச் சிரிக்க வைக்கும் மொழி இது!',
        teacher:
          'படி 1: பைதான் எளிய ஆங்கிலம் போல் படிக்கக் கூடிய உயர்மட்ட நிரலாக்க மொழி. படி 2: இதில் குறைந்த வரிகளில் பெரிய வேலைகளைச் செய்யலாம். உதாரணம்: print("Vanakkam") என்ற ஒரே வரியில் முழுப் பைதான் நிரலை இயக்கலாம்!',
        professional:
          'பைதான் (Python) என்பது தெளிவான குறியீட்டு அமைப்பு மற்றும் விரைவான மேம்பாட்டிற்காக வடிவமைக்கப்பட்ட உயர்மட்ட நிரலாக்க மொழியாகும். செயற்கை நுண்ணறிவு, தரவு அறிவியல் மற்றும் பின்தளச் சேவைகளில் இது பரவலாகப் பயன்படுத்தப்படுகிறது.',
      },
    },
  },
  {
    id: 'java',
    names: {
      english: 'Java',
      tanglish: 'Java',
      tamil: 'ஜாவா (Java)',
    },
    pattern: /\bjava\b(?!\s*script)|ஜாவா/i,
    responses: {
      english: {
        friendly:
          'Java is a strong, reliable object-oriented programming language famous for running almost anywhere—from Android apps to huge banking and enterprise systems!',
        funny:
          'Java was named after coffee, and honestly it feels like coffee for enterprise servers—strict about types, full of energy, and keeping millions of apps awake 24/7!',
        teacher:
          'Step 1: Java organizes code into reusable blueprints called classes and objects, and checks data types strictly before running. Step 2: It compiles to bytecode that runs on the Java Virtual Machine on Windows, Mac, or Linux. Example: Think of a Car class blueprint used to build many individual cars, or Android apps built with Java.',
        professional:
          'Java is a statically typed, object-oriented programming language designed around portability via the Java Virtual Machine (JVM). Its strong type safety, mature concurrency tools, and frameworks like Spring Boot make it a standard choice for enterprise backends, financial systems, and Android applications.',
      },
      tanglish: {
        friendly:
          'Java oru strong, reliable object-oriented programming language! Android apps, banking systems, matrum big company servers-la Java romba adhigama use aagudhu.',
        funny:
          'Java-ku coffee peru vachadhu sari dhaan! Endha server-um thoongama 24 hours work panna Java semicolons-um strong types-um help pannudhu!',
        teacher:
          'Step 1: Java code-ah classes matrum objects-ah arrange pannum, adhodu data types-ah strict-ah check pannum. Step 2: Oru thadava compile panna JVM irukka endha computer-layum run aagum. Example: Oru House blueprint vachu neraya veedu kattura madhiri, oru class-la irundhu neraya objects create pannalam.',
        professional:
          'Java enbadhu statically typed, object-oriented programming language aagum. Java Virtual Machine (JVM) moolam cross-platform portability tharugiradhu; enterprise backends, financial platforms, matrum Android development-il paravalaaga payanpadugiradhu.',
      },
      tamil: {
        friendly:
          'ஜாவா (Java) என்பது மிக வலிமையான, நம்பகமான object-oriented நிரலாக்க மொழி! Android செயலிகள், வங்கி அமைப்புகள் மற்றும் பெரிய நிறுவன மென்பொருள்களில் இது அதிகம் பயன்படுத்தப்படுகிறது.',
        funny:
          'ஜாவாவுக்கு காபி பெயர் வைத்தது பொருத்தமே! பெரிய சர்வர்களைத் தூங்கவிடாமல் 24 மணி நேரமும் சுறுசுறுப்பாக இயங்க வைக்கும் காபி போன்ற மொழி இது!',
        teacher:
          'படி 1: ஜாவா குறியீட்டை classes மற்றும் objects என்ற அமைப்புகளாகப் பிரிக்கிறது. படி 2: ஒருமுறை உருவாக்கிய நிரல் JVM மூலம் பல சாதனங்களில் இயங்கும். உதாரணம்: ஒரே கார் வரைபடத்தைக் கொண்டு பல கார்களை உருவாக்குவது போல, ஒரு class-லிருந்து பல objects உருவாக்கலாம்.',
        professional:
          'ஜாவா (Java) என்பது நிலையான தரவு வகை சரிபார்ப்பு (static typing) கொண்ட object-oriented நிரலாக்க மொழியாகும். JVM வழியாக அனைத்துத் தளங்களிலும் இயங்கும் தன்மையால் நிறுவனப் பின்தள அமைப்புகள் மற்றும் Android செயலிகளில் இது முக்கியப் பங்கு வகிக்கிறது.',
      },
    },
  },
  {
    id: 'javascript',
    names: {
      english: 'JavaScript and TypeScript',
      tanglish: 'JavaScript matrum TypeScript',
      tamil: 'ஜாவாஸ்கிரிப்ட் மற்றும் டைப்ஸ்கிரிப்ட்',
    },
    pattern: /\b(javascript|typescript|node\.?js|react|js)\b|ஜாவாஸ்கிரிப்ட்/i,
    responses: {
      english: {
        friendly:
          'JavaScript is the language that makes websites interactive and alive, while TypeScript adds helpful type checks on top so big apps stay bug-free!',
        funny:
          'JavaScript is the only language where "1" + 1 equals "11" just to keep life exciting—and TypeScript is the friendly safety helmet developers wear while coding it!',
        teacher:
          'Step 1: HTML builds a webpage structure and CSS styles it, while JavaScript adds buttons, animations, and live updates. Step 2: TypeScript checks variable types before the code runs to catch typos early. Example: Clicking Send in this chat triggers JavaScript functions right inside your browser!',
        professional:
          'JavaScript is the primary runtime language for interactive web browsers and Node.js server applications. TypeScript extends JavaScript with static type checking, improving maintainability, tooling accuracy, and defect prevention in production codebases.',
      },
      tanglish: {
        friendly:
          'JavaScript dhaan websites-ah interactive-ah maathura language! TypeScript adhu mela type safety kuduthu bugs varama paathukkum.',
        funny:
          'JavaScript-la "1" + 1 = "11" nu magic nadakkum! Adhunaala dhaan programmers TypeScript helmet pottukittu safe-ah code panranga!',
        teacher:
          'Step 1: HTML page structure tharum, CSS design tharum, JavaScript buttons matrum live actions handle pannum. Step 2: TypeScript run panradhukku munnadi errors-ah pudikkum. Example: Inga Send button click panna JavaScript dhaan message anuppudhu!',
        professional:
          'JavaScript enbadhu web browsers matrum Node.js servers-il interactive applications uruvakka payanpadum mukkiya language aagum. TypeScript static typing serppadhaal periya projects-il maintainability matrum reliability uyargiradhu.',
      },
      tamil: {
        friendly:
          'ஜாவாஸ்கிரிப்ட் (JavaScript) இணையதளங்களை உயிரோட்டமாகவும் செயல்படக் கூடியதாகவும் மாற்றும் மொழி! TypeScript அதில் பிழைகளை முன்கூட்டியே தடுக்கும் பாதுகாப்பைச் சேர்க்கிறது.',
        funny:
          'ஜாவாஸ்கிரிப்டில் "1" + 1 என்பது "11" என்று வரும் வேடிக்கையும் உண்டு! அதனால் தான் புரோகிராமர்கள் TypeScript என்ற ஹெல்மெட் போட்டுப் பாதுகாப்பாகக் கோட் எழுதுகிறார்கள்!',
        teacher:
          'படி 1: HTML கட்டமைப்பையும் CSS அழகையும் தரும், JavaScript பொத்தான்கள் மற்றும் நேரடிச் செயல்களை இயக்கும். படி 2: TypeScript முன்கூட்டியே தரவு வகைப் பிழைகளைக் கண்டறியும். உதாரணம்: இந்த சாட்டில் Send அழுத்தும்போது JavaScript தான் இயங்குகிறது!',
        professional:
          'ஜாவாஸ்கிரிப்ட் என்பது இணைய உலாவிகள் மற்றும் Node.js சேவையகங்களில் இயங்கும் முக்கிய நிரலாக்க மொழியாகும். TypeScript நிலையான தரவு வகைச் சரிபார்ப்பை வழங்கிப் பெரிய மென்பொருள் அமைப்புகளின் நம்பகத்தன்மையை மேம்படுத்துகிறது.',
      },
    },
  },
  {
    id: 'database',
    names: {
      english: 'Databases and SQL',
      tanglish: 'Databases matrum SQL',
      tamil: 'தரவுத்தளம் மற்றும் SQL',
    },
    pattern: /\b(database|databases|sql|mysql|postgresql|mongodb|nosql)\b|தரவுத்தளம்/i,
    responses: {
      english: {
        friendly:
          'A database is an organized digital cabinet for storing and finding information fast, and SQL is the language we use to ask it questions!',
        funny:
          'A database is like a super-neat library where the librarian finds one sticky note out of a million in milliseconds—as long as you do not forget your WHERE clause!',
        teacher:
          'Step 1: A database stores data neatly in tables with rows and columns, like a smart spreadsheet. Step 2: SQL lets you search, add, or update specific rows accurately. Example: When an app loads your saved profile or orders, it queries a database!',
        professional:
          'A database is a structured system for persistent storage, indexing, and retrieval of data with consistency guarantees. Relational databases use SQL for precise querying and joins, while NoSQL stores handle flexible document or key-value schemas at scale.',
      },
      tanglish: {
        friendly:
          'Database na information-ah neat-ah store panni fast-ah edukkura digital storage! SQL na andha database kitta kelvi kekkara language.',
        funny:
          'Database oru super-fast librarian madhiri! Million records-la irundhu oru row-va millisecond-la eduthu tharum—aana DELETE podumbodhu WHERE marandhuraadhinga!',
        teacher:
          'Step 1: Database data-va tables (rows matrum columns) madhiri neat-ah save pannum. Step 2: SQL commands use panni namakku thevaiyana data-va mattum filter panni edukkalam. Example: School attendance register-la oru student mark thedra madhiri!',
        professional:
          'Database enbadhu data-vai nilayaaga store seidhu, index panni, vegamaaga retrieve seiyum structured system aagum. Relational databases-il SQL queries moolam thagavalgalai thulliyamaaga kaiyaala mudiyum.',
      },
      tamil: {
        friendly:
          'தரவுத்தளம் (Database) என்பது தகவல்களை ஒழுங்காகச் சேமித்து விரைவாகத் தேடி எடுக்கும் டிஜிட்டல் அமைப்பு! SQL என்பது அதனுடன் பேசும் மொழி.',
        funny:
          'தரவுத்தளம் ஒரு அதிவேக நூலகர் போல! கோடித் தகவல்களில் ஒன்றை நொடியில் எடுத்துத் தரும்—ஆனால் DELETE போடும்போது WHERE போட மறக்கக் கூடாது!',
        teacher:
          'படி 1: தரவுத்தளம் தகவல்களை அட்டவணைகளில் வரிசைகளாகவும் நெடுவரிசைகளாகவும் சேமிக்கும். படி 2: SQL மூலம் தேவையான தகவலைத் தேடலாம். உதாரணம்: பள்ளிப் பதிவேட்டில் ஒரு மாணவரின் மதிப்பெண்ணை உடனே தேடி எடுப்பது போல!',
        professional:
          'தரவுத்தளம் என்பது தகவல்களைப் பாதுகாப்பாகவும் கட்டமைப்போடும் சேமித்து, குறியீடுகள் மற்றும் SQL வினவல்கள் மூலம் துல்லியமாக மீட்டெடுக்கும் மென்பொருள் அமைப்பாகும்.',
      },
    },
  },
  {
    id: 'cloud_api',
    names: {
      english: 'Cloud Computing and APIs',
      tanglish: 'Cloud Computing matrum APIs',
      tamil: 'கிளவுட் கம்ப்யூட்டிங் மற்றும் API',
    },
    pattern: /\b(cloud\s*computing|aws|gcp|azure|api|apis|rest\s*api)\b|கிளவுட்/i,
    responses: {
      english: {
        friendly:
          'Cloud computing lets apps run on powerful remote servers over the internet, and an API is the messenger that carries requests and answers between apps!',
        funny:
          'The Cloud is really just someone else’s supercomputer in an air-conditioned room, and an API is the polite waiter taking your order to that kitchen and bringing back JSON!',
        teacher:
          'Step 1: Cloud computing rents storage and computing power online instead of keeping servers at home. Step 2: An API acts like a bridge between two programs using clear request and response rules. Example: A weather app calls a weather API in the cloud to show today’s forecast on your phone.',
        professional:
          'Cloud computing delivers on-demand compute, storage, and managed services over the internet with elastic scaling. Application Programming Interfaces (APIs) define standardized contracts enabling secure, structured data exchange between distributed services.',
      },
      tanglish: {
        friendly:
          'Cloud computing na internet vazhiya powerful remote servers use panradhu! API na rendu apps naduvula message kondu pora messenger madhiri.',
        funny:
          'Cloud na AC room-la irukka periya computer dhaan! API na hotel waiter madhiri—unga request-ah kitchen-ku eduthuttu poi, JSON dish-ah thirumba kondu varum!',
        teacher:
          'Step 1: Cloud-la namma files matrum servers-ah online-la rent edukkalam. Step 2: API oru bridge madhiri app-kum server-kum naduvula data exchange pannum. Example: Weather app server API-ya call panni mazhai varuma nu phone-la kaatum!',
        professional:
          'Cloud computing enbadhu internet moolam on-demand servers, storage, matrum scaling vasadhigalai vazhangugiradhu. API enbadhu irandu software systems naduvil paadhugaappana data parimaatrathirkana standardized interface aagum.',
      },
      tamil: {
        friendly:
          'கிளவுட் கம்ப்யூட்டிங் என்பது இணையம் வழியாகப் பெரிய சர்வர்களைப் பயன்படுத்துவது! API என்பது இரு செயலிகளுக்கு இடையே செய்தி கொண்டு செல்லும் பாலம் போல.',
        funny:
          'கிளவுட் என்றால் ஏசி அறையில் இருக்கும் இன்னொருவரின் சூப்பர் கம்ப்யூட்டர் தான்! API என்பது ஹோட்டல் வெயிட்டர் போல உங்கள் ஆர்டரைச் சமையலறைக்குக் கொண்டு போய் பதிலைக் கொண்டு வரும்!',
        teacher:
          'படி 1: கிளவுட் மூலம் சொந்த சர்வர் இல்லாமல் இணையத்தில் சேமிப்பும் கணினி சக்தியும் பெறலாம். படி 2: API இரு நிரல்களுக்கு இடையே தகவல் பரிமாறும் பாலம். உதாரணம்: வானிலை செயலி கிளவுட் API-ஐ அழைத்து இன்றைய வெப்பநிலையைக் காட்டுவது.',
        professional:
          'கிளவுட் கம்ப்யூட்டிங் இணையம் வழியாகத் தேவைக்கேற்பக் கணினி வளங்களையும் சேமிப்பையும் வழங்குகிறது. API என்பது பரவலாக்கப்பட்ட மென்பொருள் சேவைகளுக்கு இடையே பாதுகாப்பான மற்றும் தரப்படுத்தப்பட்ட தரவுப் பரிமாற்றத்தை உறுதி செய்கிறது.',
      },
    },
  },
  {
    id: 'coding',
    names: {
      english: 'Programming and Algorithms',
      tanglish: 'Programming matrum Algorithms',
      tamil: 'நிரலாக்கம் மற்றும் வழிமுறைகள்',
    },
    pattern: /\b(programming|coding|algorithm|algorithms|data\s*structures?|recursion|oop)\b|நிரலாக்கம்/i,
    responses: {
      english: {
        friendly:
          'Programming is writing clear instructions for a computer, and an algorithm is the step-by-step recipe you design to solve a problem!',
        funny:
          'Programming is 10 percent typing code and 90 percent wondering why a tiny missing comma broke everything—until it works and feels like magic!',
        teacher:
          'Step 1: An algorithm is a finite, ordered plan to solve a task, like a cooking recipe. Step 2: Programming translates that recipe into a language like Python or Java that computers run. Example: Sorting test scores from highest to lowest follows a step-by-step sorting algorithm.',
        professional:
          'Programming is the formal process of designing, implementing, and testing executable instructions to solve computational problems. Algorithms define the logical sequence and efficiency trade-offs, typically evaluated in time and space complexity.',
      },
      tanglish: {
        friendly:
          'Programming na computer-ku clear-ah instructions ezhudhuradhu! Algorithm na oru problem solve panna namma podra step-by-step recipe madhiri.',
        funny:
          'Coding na 10% typing, 90% oru chinna semicolon enga miss aachu nu theduradhu—aana run aanadhum semma magic feel tharum!',
        teacher:
          'Step 1: Algorithm na oru work-ah mudikka step-by-step plan, oru samayal recipe madhiri. Step 2: Andha plan-ah Python illa Java-la ezhudhuradhu programming. Example: Marks list-ah top-to-bottom sort panradhu oru algorithm dhaan!',
        professional:
          'Programming enbadhu computational problems-ai theerkka thelivana executable instructions uruvakkum murai aagum. Algorithms oru theervin logical steps matrum time-space efficiency-ai varaiyaraikkindrana.',
      },
      tamil: {
        friendly:
          'நிரலாக்கம் (Programming) என்பது கணினிக்குத் தெளிவான கட்டளைகளை எழுதுவது! Algorithm என்பது ஒரு சிக்கலைத் தீர்க்க நாம் உருவாக்கும் படிப்படியான திட்டம்.',
        funny:
          'கோடிங் என்பது 10 சதவீதம் டைப் செய்வதும், 90 சதவீதம் ஒரு சின்ன புள்ளி எங்கே விடுபட்டது என்று தேடுவதும் தான்—ஆனால் இயங்கியதும் அற்புதமாக இருக்கும்!',
        teacher:
          'படி 1: Algorithm என்பது சமையல் செய்முறை போன்ற படிப்படியான தீர்வுத் திட்டம். படி 2: அதை பைதான் அல்லது ஜாவா மொழியில் எழுதுவது நிரலாக்கம். உதாரணம்: மதிப்பெண்களை அதிகத்திலிருந்து குறைவாக வரிசைப்படுத்துவது ஒரு algorithm!',
        professional:
          'நிரலாக்கம் என்பது கணக்கீட்டுச் சிக்கல்களைத் தீர்க்கத் துல்லியமான கட்டளைகளை வடிவமைத்துச் செயல்படுத்தும் முறையாகும். வழிமுறைகள் (Algorithms) அந்தத் தீர்வின் தர்க்க வரிசையையும் செயல்திறனையும் வரையறுக்கின்றன.',
      },
    },
  },
  {
    id: 'cybersecurity',
    names: {
      english: 'Cybersecurity',
      tanglish: 'Cybersecurity',
      tamil: 'இணையப் பாதுகாப்பு (Cybersecurity)',
    },
    pattern: /\b(cyber\s*security|cybersecurity|encryption|hacking|phishing|two.?factor|2fa)\b|இணையப்\s*பாதுகாப்பு/i,
    responses: {
      english: {
        friendly:
          'Cybersecurity protects computers, networks, and personal accounts from digital threats using strong passwords, encryption, and smart habits!',
        funny:
          'Cybersecurity is making sure your password is NOT "password123" and giving every hacker a giant locked door with two-factor keys!',
        teacher:
          'Step 1: Protect access with strong unique passwords and two-factor authentication. Step 2: Encryption scrambles sensitive data so only authorized people can read it. Example: The padlock icon on HTTPS websites means your messages are encrypted in transit.',
        professional:
          'Cybersecurity encompasses the practices, controls, and cryptographic technologies designed to protect systems, networks, and data from unauthorized access or disruption, anchored by least-privilege access, encryption, and continuous monitoring.',
      },
      tanglish: {
        friendly:
          'Cybersecurity na namma accounts, devices, matrum personal data-va hackers kitta irundhu safe-ah vachikkara technology!',
        funny:
          'Cybersecurity-oda first rule: Password-ah "123456" nu vaikkadhinga! 2FA lock potta hackers-ku shock dhaan!',
        teacher:
          'Step 1: Strong unique passwords matrum 2FA use pannunga. Step 2: Encryption data-va secret code-ah maathum, adhanaala unauthorized aal padikka mudiyadhu. Example: Browser-la irukka HTTPS lock symbol namma data safe-ah pogudhu nu kaatum.',
        professional:
          'Cybersecurity enbadhu networks, systems, matrum data-vai unauthorized access matrum threats-il irundhu paadhugaakkum encryption, authentication, matrum security controls thoguppu aagum.',
      },
      tamil: {
        friendly:
          'இணையப் பாதுகாப்பு (Cybersecurity) என்பது நமது கணினி, இணையம் மற்றும் தனிப்பட்ட கணக்குகளை டிஜிட்டல் அச்சுறுத்தல்களிலிருந்து பாதுகாக்கும் முறை ஆகும்.',
        funny:
          'சைபர் செக்யூரிட்டியின் முதல் விதி: உங்கள் பாஸ்வேர்டை "123456" என்று வைக்காமல், ஹேக்கர்களுக்குப் பூட்டுப் போடுவது தான்!',
        teacher:
          'படி 1: வலிமையான கடவுச்சொல் மற்றும் இரு-படி சரிபார்ப்பு (2FA) பயன்படுத்த வேண்டும். படி 2: Encryption தகவல்களை ரகசியக் குறியீடாக மாற்றும். உதாரணம்: HTTPS இணையதளங்களில் உள்ள பூட்டுச் சின்னம் உங்கள் தகவல் பாதுகாப்பாகச் செல்வதைக் காட்டுகிறது.',
        professional:
          'இணையப் பாதுகாப்பு என்பது தரவுகள், வலையமைப்புகள் மற்றும் மென்பொருள் அமைப்புகளை அங்கீகரிக்கப்படாத அணுகலில் இருந்து பாதுகாக்கப் பயன்படும் குறியாக்கம், அணுகல் கட்டுப்பாடு மற்றும் பாதுகாப்பு நடைமுறைகளின் தொகுப்பாகும்.',
      },
    },
  },
  {
    id: 'science_basics',
    names: {
      english: 'Science and Technology',
      tanglish: 'Science matrum Technology',
      tamil: 'அறிவியல் மற்றும் தொழில்நுட்பம்',
    },
    pattern: /\b(gravity|photosynthesis|solar\s*system|internet|electricity|quantum|robotics|robot)\b|ஈர்ப்பு|ஒளிச்சேர்க்கை|இணையம்|ரோபோ/i,
    responses: {
      english: {
        friendly:
          'Science explains how our universe works through observation and experiments, while engineering turns those discoveries into helpful tools like rockets, medicine, and robots!',
        funny:
          'Science is basically asking "why does that happen?" a thousand times until you invent cool robots like me or figure out why apples fall straight down!',
        teacher:
          'Step 1: Science starts by observing nature and testing a clear idea with an experiment. Step 2: We check the evidence to learn the rule behind how things work. Example: Gravity pulls an apple toward Earth, and photosynthesis lets green leaves turn sunlight into plant food!',
        professional:
          'Scientific inquiry investigates natural phenomena through testable hypotheses, empirical measurement, and reproducible evidence. Engineering and technology apply those validated principles to build reliable real-world systems.',
      },
      tanglish: {
        friendly:
          'Science namma ulagam epdi work aagudhu nu experiments vazhiya purinjikkum; technology andha arivai use panni robots, internet, rockets ellam create pannum!',
        funny:
          'Science na "idhu yen ipdi nadakkudhu?" nu 1000 thadava kettu, apple keela vizhundhadhu-la irundhu rocket vidura varaikkum kandupidikkaradhu dhaan!',
        teacher:
          'Step 1: Nature-ah gavanichu oru kelvi ketpom. Step 2: Experiment panni proof paapom. Example: Gravity dhaan apple-ah keezha izhukkudhu; photosynthesis moolam plants sunlight-la irundhu food thayaarikkum!',
        professional:
          'Scientific method enbadhu observation, hypothesis testing, matrum empirical evidence moolam iyarkai vidhigalai kandariyum murai aagum; andha arivai technology nadaimurai theervugalaga maattrugiradhu.',
      },
      tamil: {
        friendly:
          'அறிவியல் என்பது சோதனைகள் மூலம் இயற்கை எப்படி இயங்குகிறது என்பதைப் புரிந்துகொள்வது; தொழில்நுட்பம் அந்த அறிவைப் பயன்படுத்தி பயனுள்ள கருவிகளை உருவாக்குகிறது!',
        funny:
          'அறிவியல் என்றால் "இது ஏன் இப்படி நடக்கிறது?" என்று ஆயிரம் முறை கேட்டு, ஆப்பிள் கீழே விழுந்ததிலிருந்து ராக்கெட் விடும் வரை கண்டுபிடிப்பது தான்!',
        teacher:
          'படி 1: இயற்கையைக் கவனித்து ஒரு கேள்வியை உருவாக்குவது. படி 2: சோதனை செய்து ஆதாரத்தைச் சரிபார்ப்பது. உதாரணம்: ஈர்ப்பு விசை ஆப்பிளைக் கீழே இழுக்கிறது; ஒளிச்சேர்க்கை மூலம் தாவரங்கள் சூரிய ஒளியிலிருந்து உணவு தயாரிக்கின்றன!',
        professional:
          'அறிவியல் என்பது சோதனைக்கு உட்பட்ட கருதுகோள்கள் மற்றும் அளவிடக்கூடிய ஆதாரங்கள் மூலம் இயற்கை நிகழ்வுகளை ஆராயும் துறையாகும்; தொழில்நுட்பம் அந்தக் கோட்பாடுகளை நடைமுறைத் தீர்வுகளாக மாற்றுகிறது.',
      },
    },
  },
];

function extractSubjectPhrase(rawText: string): string {
  const cleaned = rawText
    .trim()
    .replace(/[?!.]+$/g, '')
    .replace(
      /^(please\s+)?(can you\s+|could you\s+)?(tell me about|tell me|explain to me|explain|what is a|what is an|what is the|what is|what are|whats|what's|who is|why is|why do|why does|how does|how do|how to|how can i|how can|define|describe|teach me about|teach me|give me an overview of|compare)\s+/i,
      '',
    )
    .replace(/\s+(enraal enna|na enna|pathi sollunga|pathi sollu|epdi work aagudhu|என்றால் என்ன|பற்றி சொல்லு|பற்றி விளக்கு)$/i, '')
    .trim();

  const candidate = cleaned || rawText.trim().replace(/[?!.]+$/g, '');
  if (candidate.length <= 56) {
    return candidate;
  }
  return `${candidate.slice(0, 53).trim()}...`;
}

export function matchLocalTopic(
  rawText: string,
  lang: TargetLanguage,
  personality: PersonalityMode,
): TopicReply | null {
  const matched = TOPICS.filter((topic) => topic.pattern.test(rawText));
  if (matched.length === 0) {
    return null;
  }

  // Handle comparison queries only when comparing 2+ topics explicitly (e.g. "Python vs Java", "Compare AI and Machine Learning")
  const isComparisonQuery =
    /\b(vs\.?|versus|compare|comparison|difference|differences|better|between)\b|ஒப்பீடு|வித்தியாசம்/i.test(
      rawText,
    );

  if (matched.length >= 2 && isComparisonQuery) {
    const first = matched[0];
    const second = matched[1];
    const aName = first.names[lang];
    const bName = second.names[lang];
    const aText = first.responses[lang][personality];
    const bText = second.responses[lang][personality];

    if (personality === 'teacher') {
      const stripStepPrefix = (s: string) =>
        s.replace(/^(In [^,]+,\s*)?(Step 1:|படி 1:)\s*/i, '');
      const reply =
        lang === 'tamil'
          ? `ஒப்பீடு (${aName} vs ${bName}): முதலில் ${aName}: ${stripStepPrefix(aText)} அடுத்து ${bName}: ${stripStepPrefix(bText)} உதாரணம்: உங்கள் திட்டத் தேவைக்கேற்ப இரண்டில் ஒன்றைத் தேர்ந்தெடுக்கலாம்.`
          : lang === 'tanglish'
            ? `Comparison (${aName} vs ${bName}): Modhalla ${aName} pathi paarpom: ${stripStepPrefix(aText)} Aduthadhu ${bName}: ${stripStepPrefix(bText)} Example: Unga project goal-ku thagundha madhiri correct option choose pannalam.`
            : `Let us compare ${aName} and ${bName}! First, ${aName}: ${stripStepPrefix(aText)} Next, ${bName}: ${stripStepPrefix(bText)} Example: Choose the one that best fits your task!`;
      return { reply, emotion: 'thinking' };
    }

    if (personality === 'professional') {
      const reply =
        lang === 'tamil'
          ? `ஒப்பீடு — ${aName} மற்றும் ${bName}: 1) ${aText} 2) ${bText}`
          : lang === 'tanglish'
            ? `Comparison — ${aName} vs ${bName}: 1) ${aText} 2) ${bText}`
            : `Comparison of ${aName} and ${bName}: First, ${aText} Second, ${bText}`;
      return { reply, emotion: 'thinking' };
    }

    if (personality === 'funny') {
      const reply =
        lang === 'tamil'
          ? `${aName} vs ${bName} போட்டியா? இரண்டுமே சூப்பர் ஸ்டார்கள் தான்! ${aText} அதோடு ${bText}`
          : lang === 'tanglish'
            ? `${aName} vs ${bName} match-ah? Rendume mass dhaan! ${aText} Adhoda ${bText}`
            : `Friendly showdown between ${aName} and ${bName}! ${aText} Meanwhile, ${bText}`;
      return { reply, emotion: 'happy' };
    }

    const reply =
      lang === 'tamil'
        ? `${aName} மற்றும் ${bName} இரண்டும் சுவாரஸ்யமானவை! ${aText} மேலும், ${bText}`
        : lang === 'tanglish'
          ? `${aName} matrum ${bName} rendume super! ${aText} Adhoda, ${bText}`
          : `Great comparison! ${aText} And for ${bName}: ${bText}`;
    return { reply, emotion: 'thinking' };
  }

  const entry = matched[0];
  const reply = entry.responses[lang][personality];
  const emotion: RobotEmotion =
    personality === 'funny'
      ? 'happy'
      : personality === 'teacher' || personality === 'professional'
        ? 'thinking'
        : 'thinking';

  return { reply, emotion };
}

export function buildQuestionAwareLocalReply(
  rawText: string,
  lang: TargetLanguage,
  personality: PersonalityMode,
): TopicReply {
  const subject = extractSubjectPhrase(rawText);
  const isHowTo = /\b(how to|how do|how can|steps|guide)\b|எப்படி/i.test(rawText);
  const isWhy = /\b(why)\b|ஏன்|\byen\b/i.test(rawText);

  if (personality === 'teacher') {
    if (lang === 'tamil') {
      const reply = `Local Mode குறிப்பு: Gemini AI தற்போது கிடைக்காததால் "${subject}" குறித்து முழு நேரடி விவரம் தர முடியவில்லை. படி 1: "${subject}" என்பதன் அடிப்படை வரையறையைப் புரிந்துகொள்ளுங்கள். படி 2: அதன் ஒரு எளிய பயன்பாட்டு உதாரணத்தைப் பாருங்கள்; இதனால் கற்பது எளிதாகும். (AI, Machine Learning, Python, Java, கணிதம் ஆகியவற்றையும் உள்ளூரில் விளக்க முடியும்.)`;
      return { reply, emotion: 'thinking' };
    }
    if (lang === 'tanglish') {
      const reply = `Local Mode note: Gemini AI ippo unavailable-ah irukkaradhala "${subject}" pathi full live detail edukka mudiyala. Step 1: "${subject}"-oda basic meaning enna nu paarunga. Step 2: Adhu real life-la enga use aagudhu nu oru chinna example-oda connect pannunga! (Local-la AI, Machine Learning, Python, Java, math pathi ketkalama?)`;
      return { reply, emotion: 'thinking' };
    }
    const stepFocus = isHowTo
      ? `Step 1: Break "${subject}" into small, testable goals you can practice one at a time. Step 2: Check your result after each step before moving on.`
      : isWhy
        ? `Step 1: Look for the main cause behind "${subject}". Step 2: Trace how that cause leads to the effect you observe.`
        : `Step 1: Start with a clear, simple definition of "${subject}". Step 2: Connect it to one real-world situation you already know.`;
    const reply = `Local Mode note: Gemini AI is unavailable right now, so I cannot fetch deep live details on "${subject}". ${stepFocus} Example: When learning "${subject}", writing a two-sentence summary in your own words checks understanding fast—and I can also give full local lessons on AI, Machine Learning, Python, Java, or math!`;
    return { reply, emotion: 'thinking' };
  }

  if (personality === 'professional') {
    if (lang === 'tamil') {
      const reply = `Local Mode அறிவிப்பு: Gemini AI சேவை தற்போது கிடைக்காததால் "${subject}" குறித்த விரிவான நேரடிப் பதிலை உருவாக்க முடியவில்லை. பரிந்துரை: "${subject}" தொடர்பான முதன்மை நோக்கம், முக்கியக் கூறுகள் மற்றும் நடைமுறைப் பயன்பாட்டைக் கொண்டு ஆய்வு செய்யவும்; AI, Machine Learning, Python, Java மற்றும் கணிதத்திற்கு உள்ளூர் விளக்கங்கள் உள்ளன.`;
      return { reply, emotion: 'thinking' };
    }
    if (lang === 'tanglish') {
      const reply = `Local Mode notice: Gemini AI tarpodhu unavailable-ah ulladhaal "${subject}" kuritha deep live explanation generate panna mudiyavillai. Structured approach: "${subject}"-in core objective, mukkiya elements, matrum practical use-case-ai pirithu paarungal; AI, Machine Learning, Python, Java matrum math-ku local answers thayaraga ullana.`;
      return { reply, emotion: 'thinking' };
    }
    const reply = `Local Mode notice: Gemini AI is currently unavailable, so I cannot generate a live deep analysis for "${subject}". Structured approach: First, clarify the core scope of "${subject}"; second, examine its key inputs or constraints; third, verify a concrete use case. For immediate full local explanations, you may ask about AI, Machine Learning, Python, Java, Databases, or arithmetic.`;
    return { reply, emotion: 'thinking' };
  }

  if (personality === 'funny') {
    if (lang === 'tamil') {
      const reply = `Local Mode: "${subject}" பற்றி என்னிடம் கேட்கிறீர்களா? Gemini AI இப்போது ஓய்வு எடுப்பதால் என் சிறிய உள்ளூர் மூளையில் முழுத் தகவல் இல்லை! ஆனால் AI, Machine Learning, Python, Java அல்லது ஒரு ஜோக் கேட்டால் உடனே சொல்வேன்!`;
      return { reply, emotion: 'confused' };
    }
    if (lang === 'tanglish') {
      const reply = `Local Mode: "${subject}" pathi semma question kettenga! Aana Gemini AI ippo coffee break-la irukkaradhala en local memory-la full detail illa. Adhuvaraikkum AI, Machine Learning, Python, Java, illa oru joke try pannalama?`;
      return { reply, emotion: 'confused' };
    }
    const reply = `Local Mode: Ooh, "${subject}" is a great question! Gemini AI is taking a break right now, so my local robot brain only has the cliff-notes version. Want a fun local breakdown on AI, Machine Learning, Python, Java, or a quick joke while we wait?`;
    return { reply, emotion: 'confused' };
  }

  // Friendly default
  if (lang === 'tamil') {
    const reply = `Local Mode: "${subject}" பற்றி கேட்டதற்கு நன்றி! Gemini AI தற்போது கிடைக்காததால் அதைப் பற்றி விரிவாகப் பதிலளிக்க முடியவில்லை. ஆனால் AI, Machine Learning, Python, Java, நேரம், தேதி அல்லது கணக்கு பற்றித் தாராளமாகக் கேட்கலாம்!`;
    return { reply, emotion: 'confused' };
  }
  if (lang === 'tanglish') {
    const reply = `Local Mode: "${subject}" pathi kettadhukku thanks! Gemini AI ippo unavailable-ah irukkaradhala idha pathi full-ah pesa mudiyala. Aana AI, Machine Learning, Python, Java, time, illa math pathi ketta udane solluven!`;
    return { reply, emotion: 'confused' };
  }
  const reply = `Local Mode: Thanks for asking about "${subject}"! Because Gemini AI is currently unavailable, I do not have a full live answer for "${subject}" right now. I can still help locally with topics like AI, Machine Learning, Python, Java, math, time, or a fun fact!`;
  return { reply, emotion: 'confused' };
}
