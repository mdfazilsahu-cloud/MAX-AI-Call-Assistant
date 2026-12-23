import type {
  CompanionMode,
  GameArenaStats,
  GameDifficulty,
  GameExpressionCue,
  MemoryCardItem,
  MemoryDifficultyConfig,
  QuizCategory,
  QuizCategoryFilter,
  QuizQuestion,
} from '../types/gameArena';
import type { RobotEmotion } from '../types/robot';

export const GAME_ARENA_STORAGE_KEY = 'max_game_arena_stats_v1';

export const EXPRESSION_TO_ROBOT_EMOTION: Record<GameExpressionCue, RobotEmotion> = {
  neutral: 'neutral',
  thinking: 'thinking',
  happy: 'happy',
  surprised: 'surprised',
  celebrating: 'excited',
};

export const EXPRESSION_LABELS: Record<GameExpressionCue, string> = {
  neutral: 'Ready',
  thinking: 'Thinking',
  happy: 'Happy',
  surprised: 'Surprised',
  celebrating: 'Celebrating',
};

export const MEMORY_DIFFICULTY_CONFIGS: Record<GameDifficulty, MemoryDifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    pairs: 6,
    columnsMobile: 3,
    columnsDesktop: 4,
    parMoves: 10,
    parSeconds: 45,
    baseMatchPoints: 100,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    pairs: 8,
    columnsMobile: 4,
    columnsDesktop: 4,
    parMoves: 15,
    parSeconds: 75,
    baseMatchPoints: 140,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    pairs: 10,
    columnsMobile: 4,
    columnsDesktop: 5,
    parMoves: 20,
    parSeconds: 105,
    baseMatchPoints: 180,
  },
};

export const MEMORY_SYMBOLS: Array<{
  pairId: string;
  symbol: string;
  label: string;
  accent: string;
  bgClass: string;
  borderClass: string;
}> = [
  {
    pairId: 'rocket',
    symbol: '🚀',
    label: 'Rocket',
    accent: '#38bdf8',
    bgClass: 'from-sky-500/30 to-blue-700/35',
    borderClass: 'border-sky-400/60',
  },
  {
    pairId: 'robot',
    symbol: '🤖',
    label: 'Robot',
    accent: '#a78bfa',
    bgClass: 'from-violet-500/30 to-indigo-700/35',
    borderClass: 'border-violet-400/60',
  },
  {
    pairId: 'planet',
    symbol: '🪐',
    label: 'Planet',
    accent: '#f59e0b',
    bgClass: 'from-amber-500/28 to-orange-700/35',
    borderClass: 'border-amber-400/60',
  },
  {
    pairId: 'lightning',
    symbol: '⚡',
    label: 'Lightning',
    accent: '#facc15',
    bgClass: 'from-yellow-400/25 to-amber-600/35',
    borderClass: 'border-yellow-300/60',
  },
  {
    pairId: 'gem',
    symbol: '💎',
    label: 'Diamond',
    accent: '#22d3ee',
    bgClass: 'from-cyan-400/28 to-teal-700/35',
    borderClass: 'border-cyan-300/60',
  },
  {
    pairId: 'dna',
    symbol: '🧬',
    label: 'DNA',
    accent: '#34d399',
    bgClass: 'from-emerald-500/28 to-teal-700/35',
    borderClass: 'border-emerald-400/60',
  },
  {
    pairId: 'star',
    symbol: '🌟',
    label: 'Star',
    accent: '#fde047',
    bgClass: 'from-amber-400/28 to-yellow-700/35',
    borderClass: 'border-amber-300/60',
  },
  {
    pairId: 'trophy',
    symbol: '🏆',
    label: 'Trophy',
    accent: '#fbbf24',
    bgClass: 'from-orange-400/28 to-amber-700/35',
    borderClass: 'border-amber-400/60',
  },
  {
    pairId: 'gamepad',
    symbol: '🎮',
    label: 'Gamepad',
    accent: '#c084fc',
    bgClass: 'from-purple-500/30 to-fuchsia-700/35',
    borderClass: 'border-purple-400/60',
  },
  {
    pairId: 'fire',
    symbol: '🔥',
    label: 'Flame',
    accent: '#fb7185',
    bgClass: 'from-rose-500/30 to-orange-700/35',
    borderClass: 'border-rose-400/60',
  },
];

export const QUIZ_CATEGORIES: QuizCategory[] = [
  'Science',
  'Technology',
  'AI/ML',
  'General Knowledge',
  'Computer Science',
];

export const QUIZ_DIFFICULTY_POINTS: Record<GameDifficulty, number> = {
  easy: 100,
  medium: 150,
  hard: 220,
};

export const QUIZ_CHALLENGE_SECONDS: Record<GameDifficulty, number> = {
  easy: 20,
  medium: 15,
  hard: 12,
};

export const QUIZ_QUESTIONS: QuizQuestion[] = [
  // ==================== SCIENCE ====================
  {
    id: 'sci-e1',
    category: 'Science',
    difficulty: 'easy',
    question: 'Which planet is known as the Red Planet?',
    options: ['Venus', 'Mars', 'Jupiter', 'Mercury'],
    correctIndex: 1,
    explanation: 'Mars looks reddish because its surface is rich in iron oxide (rust).',
  },
  {
    id: 'sci-e2',
    category: 'Science',
    difficulty: 'easy',
    question: 'What gas do plants absorb from the air during photosynthesis?',
    options: ['Oxygen', 'Nitrogen', 'Carbon Dioxide', 'Helium'],
    correctIndex: 2,
    explanation: 'Plants take in carbon dioxide and use sunlight to make food, releasing oxygen.',
  },
  {
    id: 'sci-e3',
    category: 'Science',
    difficulty: 'easy',
    question: 'What is the chemical symbol for water?',
    options: ['CO2', 'H2O', 'O2', 'NaCl'],
    correctIndex: 1,
    explanation: 'Each water molecule has two hydrogen atoms (H2) bonded to one oxygen atom (O).',
  },
  {
    id: 'sci-e4',
    category: 'Science',
    difficulty: 'easy',
    question: 'Which organ pumps blood throughout the human body?',
    options: ['Lungs', 'Brain', 'Heart', 'Liver'],
    correctIndex: 2,
    explanation: 'The heart is a muscular pump that circulates oxygen-rich blood everywhere in the body.',
  },
  {
    id: 'sci-m1',
    category: 'Science',
    difficulty: 'medium',
    question: 'Which powerhouse organelle produces most of a cell’s ATP energy?',
    options: ['Ribosome', 'Mitochondrion', 'Golgi apparatus', 'Lysosome'],
    correctIndex: 1,
    explanation: 'Mitochondria convert nutrients into usable ATP through cellular respiration.',
  },
  {
    id: 'sci-m2',
    category: 'Science',
    difficulty: 'medium',
    question: 'Approximately how long does sunlight take to reach Earth?',
    options: ['8 seconds', '8 minutes', '45 minutes', '2 hours'],
    correctIndex: 1,
    explanation: 'Light travels about 150 million km from the Sun to Earth in roughly 8 minutes and 20 seconds.',
  },
  {
    id: 'sci-m3',
    category: 'Science',
    difficulty: 'medium',
    question: 'What is the most abundant gas in Earth’s atmosphere?',
    options: ['Oxygen', 'Argon', 'Carbon Dioxide', 'Nitrogen'],
    correctIndex: 3,
    explanation: 'Nitrogen makes up about 78% of Earth’s atmosphere, while oxygen is about 21%.',
  },
  {
    id: 'sci-m4',
    category: 'Science',
    difficulty: 'medium',
    question: 'Which element has the atomic number 6 and forms the backbone of organic life?',
    options: ['Carbon', 'Silicon', 'Oxygen', 'Boron'],
    correctIndex: 0,
    explanation: 'Carbon has 6 protons and forms four stable covalent bonds, enabling complex biological molecules.',
  },
  {
    id: 'sci-h1',
    category: 'Science',
    difficulty: 'hard',
    question: 'Which subatomic particle carries a negative electric charge?',
    options: ['Proton', 'Neutron', 'Electron', 'Positron'],
    correctIndex: 2,
    explanation: 'Electrons carry a -1 elementary charge and orbit around the positively charged nucleus.',
  },
  {
    id: 'sci-h2',
    category: 'Science',
    difficulty: 'hard',
    question: 'What phenomenon explains why a wave’s pitch shifts when its source moves toward you?',
    options: ['Photoelectric effect', 'Doppler effect', 'Diffraction', 'Refraction'],
    correctIndex: 1,
    explanation: 'The Doppler effect compresses wavelengths in front of a moving source, raising observed frequency.',
  },
  {
    id: 'sci-h3',
    category: 'Science',
    difficulty: 'hard',
    question: 'What is the SI unit of electrical resistance?',
    options: ['Watt', 'Volt', 'Ohm', 'Ampere'],
    correctIndex: 2,
    explanation: 'Resistance is measured in ohms (Ω), defined as one volt per ampere.',
  },
  {
    id: 'sci-h4',
    category: 'Science',
    difficulty: 'hard',
    question: 'In DNA, which nitrogenous base always pairs with Guanine?',
    options: ['Adenine', 'Thymine', 'Uracil', 'Cytosine'],
    correctIndex: 3,
    explanation: 'Guanine (G) pairs with Cytosine (C) via three hydrogen bonds, while A pairs with T.',
  },

  // ==================== TECHNOLOGY ====================
  {
    id: 'tech-e1',
    category: 'Technology',
    difficulty: 'easy',
    question: 'What does Wi-Fi allow devices to do?',
    options: ['Charge batteries faster', 'Connect to a network wirelessly', 'Store photos permanently', 'Cool the CPU'],
    correctIndex: 1,
    explanation: 'Wi-Fi uses radio waves so phones, laptops, and gadgets connect to local networks without cables.',
  },
  {
    id: 'tech-e2',
    category: 'Technology',
    difficulty: 'easy',
    question: 'Which component acts as the main "brain" executing instructions in a computer?',
    options: ['CPU', 'Monitor', 'Speaker', 'Mouse'],
    correctIndex: 0,
    explanation: 'The Central Processing Unit (CPU) fetches, decodes, and executes program instructions.',
  },
  {
    id: 'tech-e3',
    category: 'Technology',
    difficulty: 'easy',
    question: 'What does "URL" stand for on the web?',
    options: ['Universal Radio Link', 'Uniform Resource Locator', 'Unified Routing Layer', 'User Read List'],
    correctIndex: 1,
    explanation: 'A URL is the web address that locates a specific resource on the internet.',
  },
  {
    id: 'tech-e4',
    category: 'Technology',
    difficulty: 'easy',
    question: 'Which clean energy technology converts sunlight directly into electricity?',
    options: ['Wind turbine', 'Solar panel', 'Hydro dam', 'Geothermal pump'],
    correctIndex: 1,
    explanation: 'Solar photovoltaic panels generate direct current electricity when hit by photons of light.',
  },
  {
    id: 'tech-m1',
    category: 'Technology',
    difficulty: 'medium',
    question: 'What advantage does an SSD have over a traditional spinning hard drive (HDD)?',
    options: ['Uses magnetic tape', 'Faster read/write speeds with no moving parts', 'Needs no electricity', 'Only stores text'],
    correctIndex: 1,
    explanation: 'Solid-state drives store data in flash memory, delivering much faster access and durability.',
  },
  {
    id: 'tech-m2',
    category: 'Technology',
    difficulty: 'medium',
    question: 'What does the "S" in HTTPS signify?',
    options: ['Speed', 'Secure', 'Server', 'Static'],
    correctIndex: 1,
    explanation: 'HTTPS encrypts web traffic using TLS so data stays private and protected in transit.',
  },
  {
    id: 'tech-m3',
    category: 'Technology',
    difficulty: 'medium',
    question: 'Which wireless standard enables short-range tap-to-pay on smartphones?',
    options: ['GPS', 'NFC', 'SATA', 'HDMI'],
    correctIndex: 1,
    explanation: 'Near Field Communication (NFC) operates over just a few centimeters for secure contactless payments.',
  },
  {
    id: 'tech-m4',
    category: 'Technology',
    difficulty: 'medium',
    question: 'Which orbital constellation delivers satellite internet using thousands of low-Earth satellites?',
    options: ['Hubble', 'Starlink', 'Voyager', 'Cassini'],
    correctIndex: 1,
    explanation: 'Low-Earth orbit constellations like Starlink reduce latency compared with high geostationary satellites.',
  },
  {
    id: 'tech-h1',
    category: 'Technology',
    difficulty: 'hard',
    question: 'In public-key cryptography, which key do you share freely so others can encrypt messages to you?',
    options: ['Private key', 'Public key', 'Master hash', 'Session salt'],
    correctIndex: 1,
    explanation: 'Anyone can encrypt with your public key, while only your secret private key can decrypt it.',
  },
  {
    id: 'tech-h2',
    category: 'Technology',
    difficulty: 'hard',
    question: 'What is the purpose of a CDN (Content Delivery Network)?',
    options: ['Compile source code', 'Serve static assets faster from servers near users', 'Replace RAM', 'Encrypt USB drives'],
    correctIndex: 1,
    explanation: 'CDNs cache content at distributed edge nodes worldwide, lowering latency and server load.',
  },
  {
    id: 'tech-h3',
    category: 'Technology',
    difficulty: 'hard',
    question: 'Which lithography technique is used to manufacture cutting-edge sub-5nm processor chips?',
    options: ['EUV (Extreme Ultraviolet)', 'Inkjet etching', 'Infrared soldering', 'Sonic stamping'],
    correctIndex: 0,
    explanation: 'EUV lithography uses 13.5nm wavelength light to pattern ultra-tiny transistor features on silicon.',
  },
  {
    id: 'tech-h4',
    category: 'Technology',
    difficulty: 'hard',
    question: 'What does Docker package together so apps run consistently across environments?',
    options: ['Only HTML files', 'Code, runtime, libraries, and dependencies in a container', 'BIOS firmware', 'Router cables'],
    correctIndex: 1,
    explanation: 'Containers bundle an app with its dependencies, eliminating "works on my machine" surprises.',
  },

  // ==================== AI/ML ====================
  {
    id: 'ai-e1',
    category: 'AI/ML',
    difficulty: 'easy',
    question: 'What does "AI" stand for?',
    options: ['Automated Internet', 'Artificial Intelligence', 'Active Interface', 'Analog Input'],
    correctIndex: 1,
    explanation: 'Artificial Intelligence refers to systems designed to perform tasks associated with human intelligence.',
  },
  {
    id: 'ai-e2',
    category: 'AI/ML',
    difficulty: 'easy',
    question: 'In Machine Learning, what do we feed a model so it can learn patterns?',
    options: ['Training data', 'Batteries', 'Screen brightness', 'Keyboard clicks'],
    correctIndex: 0,
    explanation: 'ML models adjust internal parameters by finding statistical patterns across training data.',
  },
  {
    id: 'ai-e3',
    category: 'AI/ML',
    difficulty: 'easy',
    question: 'Which type of AI system is designed to understand and generate human language?',
    options: ['Large Language Model (LLM)', 'Thermostat', 'Barcode Scanner', 'Clock Timer'],
    correctIndex: 0,
    explanation: 'LLMs are neural networks trained on large text corpora to predict and generate coherent language.',
  },
  {
    id: 'ai-e4',
    category: 'AI/ML',
    difficulty: 'easy',
    question: 'What is a chatbot’s input text prompt usually called?',
    options: ['A cable', 'A prompt', 'A pixel', 'A socket'],
    correctIndex: 1,
    explanation: 'A prompt is the instruction or question provided to guide an AI model’s response.',
  },
  {
    id: 'ai-m1',
    category: 'AI/ML',
    difficulty: 'medium',
    question: 'What happens when a machine learning model "overfits"?',
    options: ['It trains too quickly to load', 'It memorizes training noise and generalizes poorly', 'It deletes its dataset', 'It uses zero memory'],
    correctIndex: 1,
    explanation: 'An overfitted model scores great on training data but performs poorly on unseen test examples.',
  },
  {
    id: 'ai-m2',
    category: 'AI/ML',
    difficulty: 'medium',
    question: 'Which learning paradigm trains an agent using rewards and penalties from an environment?',
    options: ['Reinforcement Learning', 'Unsupervised Clustering', 'Linear Interpolation', 'Manual Scripting'],
    correctIndex: 0,
    explanation: 'In Reinforcement Learning, agents learn policies that maximize cumulative reward over time.',
  },
  {
    id: 'ai-m3',
    category: 'AI/ML',
    difficulty: 'medium',
    question: 'What are "tokens" in a modern text-based AI model?',
    options: ['Physical coins', 'Chunks of text such as words or subwords', 'Display pixels', 'Cloud passwords'],
    correctIndex: 1,
    explanation: 'Tokenizers split text into numeric subword pieces so neural networks can process language efficiently.',
  },
  {
    id: 'ai-m4',
    category: 'AI/ML',
    difficulty: 'medium',
    question: 'Which neural network architecture powers most modern LLMs?',
    options: ['Transformer', 'Bubble Tree', 'Shift Register', 'Decision Table'],
    correctIndex: 0,
    explanation: 'Transformers use self-attention to weigh relationships between all tokens in parallel.',
  },
  {
    id: 'ai-h1',
    category: 'AI/ML',
    difficulty: 'hard',
    question: 'What mathematical mechanism in a Transformer lets tokens focus on other relevant tokens?',
    options: ['Self-attention', 'Hash collision', 'Bubble sort', 'Greedy paging'],
    correctIndex: 0,
    explanation: 'Self-attention computes similarity scores between Query, Key, and Value vectors to gather context.',
  },
  {
    id: 'ai-h2',
    category: 'AI/ML',
    difficulty: 'hard',
    question: 'Which technique reduces hallucinations by retrieving external facts before generating an answer?',
    options: ['Dropout', 'RAG (Retrieval-Augmented Generation)', 'Quantization', 'Batch norm'],
    correctIndex: 1,
    explanation: 'RAG fetches relevant grounded documents at query time and injects them into the model context.',
  },
  {
    id: 'ai-h3',
    category: 'AI/ML',
    difficulty: 'hard',
    question: 'What is the main purpose of gradient descent during neural network training?',
    options: ['Compress PNG files', 'Minimize the loss function by updating weights', 'Generate IP addresses', 'Double screen FPS'],
    correctIndex: 1,
    explanation: 'Gradient descent steps model weights opposite the loss gradient to steadily reduce prediction error.',
  },
  {
    id: 'ai-h4',
    category: 'AI/ML',
    difficulty: 'hard',
    question: 'What do vector embeddings represent in semantic search?',
    options: ['File timestamps', 'Numeric coordinates capturing meaning similarity', 'CSS colors', 'MAC addresses'],
    correctIndex: 1,
    explanation: 'Similar ideas land close together in embedding space, letting search match meaning beyond exact keywords.',
  },

  // ==================== GENERAL KNOWLEDGE ====================
  {
    id: 'gk-e1',
    category: 'General Knowledge',
    difficulty: 'easy',
    question: 'Which ocean is the largest on Earth?',
    options: ['Atlantic Ocean', 'Indian Ocean', 'Arctic Ocean', 'Pacific Ocean'],
    correctIndex: 3,
    explanation: 'The Pacific Ocean covers about one-third of Earth’s entire surface area.',
  },
  {
    id: 'gk-e2',
    category: 'General Knowledge',
    difficulty: 'easy',
    question: 'How many continents are there on Earth?',
    options: ['5', '6', '7', '8'],
    correctIndex: 2,
    explanation: 'The seven continents are Asia, Africa, North America, South America, Antarctica, Europe, and Australia.',
  },
  {
    id: 'gk-e3',
    category: 'General Knowledge',
    difficulty: 'easy',
    question: 'Which country is famous for Mount Fuji and bullet trains?',
    options: ['Japan', 'Brazil', 'Norway', 'Egypt'],
    correctIndex: 0,
    explanation: 'Japan is home to Mount Fuji and the pioneering Shinkansen high-speed rail network.',
  },
  {
    id: 'gk-e4',
    category: 'General Knowledge',
    difficulty: 'easy',
    question: 'What is the fastest land animal on Earth?',
    options: ['Lion', 'Cheetah', 'Horse', 'Leopard'],
    correctIndex: 1,
    explanation: 'Cheetahs can accelerate quickly and reach top sprint speeds over 100 km/h (60 mph).',
  },
  {
    id: 'gk-m1',
    category: 'General Knowledge',
    difficulty: 'medium',
    question: 'Which ancient library in Egypt was famous as a center of learning?',
    options: ['Library of Alexandria', 'Library of Babel', 'Hanging Library', 'Library of Rome'],
    correctIndex: 0,
    explanation: 'Founded in the 3rd century BCE, the Library of Alexandria attracted scholars from across the ancient world.',
  },
  {
    id: 'gk-m2',
    category: 'General Knowledge',
    difficulty: 'medium',
    question: 'Which city is the capital of Australia?',
    options: ['Sydney', 'Melbourne', 'Canberra', 'Perth'],
    correctIndex: 2,
    explanation: 'Canberra was specifically planned and chosen as Australia’s capital between Sydney and Melbourne.',
  },
  {
    id: 'gk-m3',
    category: 'General Knowledge',
    difficulty: 'medium',
    question: 'Who painted the Mona Lisa?',
    options: ['Vincent van Gogh', 'Leonardo da Vinci', 'Pablo Picasso', 'Michelangelo'],
    correctIndex: 1,
    explanation: 'Renaissance polymath Leonardo da Vinci painted the Mona Lisa in the early 1500s.',
  },
  {
    id: 'gk-m4',
    category: 'General Knowledge',
    difficulty: 'medium',
    question: 'What is the longest river in South America?',
    options: ['Nile River', 'Amazon River', 'Yangtze River', 'Mississippi River'],
    correctIndex: 1,
    explanation: 'The Amazon River carries more water than any other river on Earth and spans across South America.',
  },
  {
    id: 'gk-h1',
    category: 'General Knowledge',
    difficulty: 'hard',
    question: 'Which mathematician is widely celebrated as the first computer programmer?',
    options: ['Ada Lovelace', 'Blaise Pascal', 'Euclid', 'Fibonacci'],
    correctIndex: 0,
    explanation: 'In 1843, Ada Lovelace published the first algorithm intended for Charles Babbage’s Analytical Engine.',
  },
  {
    id: 'gk-h2',
    category: 'General Knowledge',
    difficulty: 'hard',
    question: 'Which strait separates Europe from Africa between Spain and Morocco?',
    options: ['Bering Strait', 'Strait of Hormuz', 'Strait of Gibraltar', 'Strait of Malacca'],
    correctIndex: 2,
    explanation: 'The Strait of Gibraltar connects the Atlantic Ocean to the Mediterranean Sea.',
  },
  {
    id: 'gk-h3',
    category: 'General Knowledge',
    difficulty: 'hard',
    question: 'In what year did humans first land on the Moon during Apollo 11?',
    options: ['1965', '1969', '1972', '1975'],
    correctIndex: 1,
    explanation: 'Apollo 11 landed on the Moon on July 20, 1969, with Neil Armstrong and Buzz Aldrin walking on its surface.',
  },
  {
    id: 'gk-h4',
    category: 'General Knowledge',
    difficulty: 'hard',
    question: 'Which desert is the largest hot desert in the world?',
    options: ['Gobi Desert', 'Arabian Desert', 'Sahara Desert', 'Kalahari Desert'],
    correctIndex: 2,
    explanation: 'The Sahara spans about 9.2 million km² across North Africa (Antarctica is the largest cold desert).',
  },

  // ==================== COMPUTER SCIENCE ====================
  {
    id: 'cs-e1',
    category: 'Computer Science',
    difficulty: 'easy',
    question: 'Which number system uses only the digits 0 and 1?',
    options: ['Decimal', 'Octal', 'Binary', 'Hexadecimal'],
    correctIndex: 2,
    explanation: 'Binary (base 2) represents all digital data using bits that are either 0 or 1.',
  },
  {
    id: 'cs-e2',
    category: 'Computer Science',
    difficulty: 'easy',
    question: 'What is a repeatable bug-finding step-by-step recipe called in programming?',
    options: ['Algorithm', 'Speaker', 'Cable', 'Wallpaper'],
    correctIndex: 0,
    explanation: 'An algorithm is a clear sequence of instructions that solves a problem or computes a result.',
  },
  {
    id: 'cs-e3',
    category: 'Computer Science',
    difficulty: 'easy',
    question: 'Which language is primarily used to style the look and layout of web pages?',
    options: ['SQL', 'CSS', 'Python', 'C'],
    correctIndex: 1,
    explanation: 'Cascading Style Sheets (CSS) control colors, typography, spacing, and responsive layouts.',
  },
  {
    id: 'cs-e4',
    category: 'Computer Science',
    difficulty: 'easy',
    question: 'How many bits make up one byte?',
    options: ['4', '8', '16', '32'],
    correctIndex: 1,
    explanation: 'One byte equals 8 bits, which can represent 256 distinct values (0 to 255).',
  },
  {
    id: 'cs-m1',
    category: 'Computer Science',
    difficulty: 'medium',
    question: 'Which data structure follows Last-In, First-Out (LIFO) order?',
    options: ['Queue', 'Stack', 'Graph', 'Heap'],
    correctIndex: 1,
    explanation: 'Like a stack of plates, the last item pushed onto a stack is the first item popped off.',
  },
  {
    id: 'cs-m2',
    category: 'Computer Science',
    difficulty: 'medium',
    question: 'What is the time complexity of Binary Search on a sorted array?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n²)'],
    correctIndex: 1,
    explanation: 'Binary search halves the remaining search space on every step, giving logarithmic O(log n) speed.',
  },
  {
    id: 'cs-m3',
    category: 'Computer Science',
    difficulty: 'medium',
    question: 'What does SQL stand for?',
    options: ['Structured Query Language', 'Simple Quick Logic', 'System Queue List', 'Serial Quality Link'],
    correctIndex: 0,
    explanation: 'SQL is the standard language for querying and managing relational databases.',
  },
  {
    id: 'cs-m4',
    category: 'Computer Science',
    difficulty: 'medium',
    question: 'What HTTP status code means "Not Found"?',
    options: ['200', '301', '404', '500'],
    correctIndex: 2,
    explanation: '404 indicates the server could not find the requested resource at that URL.',
  },
  {
    id: 'cs-h1',
    category: 'Computer Science',
    difficulty: 'hard',
    question: 'What is the average-case lookup time complexity of a well-sized hash table?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
    correctIndex: 0,
    explanation: 'Hash functions map keys directly to bucket indexes, enabling constant-time O(1) average lookup.',
  },
  {
    id: 'cs-h2',
    category: 'Computer Science',
    difficulty: 'hard',
    question: 'Which concurrency issue occurs when two processes wait forever for locks held by each other?',
    options: ['Overfitting', 'Deadlock', 'Serialization', 'Caching'],
    correctIndex: 1,
    explanation: 'Deadlock stalls threads indefinitely in a circular wait until broken or prevented by lock ordering.',
  },
  {
    id: 'cs-h3',
    category: 'Computer Science',
    difficulty: 'hard',
    question: 'In graph theory, which algorithm finds shortest paths from a source with non-negative edge weights?',
    options: ['Dijkstra’s algorithm', 'Bubble sort', 'K-means', 'Huffman coding'],
    correctIndex: 0,
    explanation: 'Dijkstra’s algorithm greedily settles the closest unvisited node using a priority queue.',
  },
  {
    id: 'cs-h4',
    category: 'Computer Science',
    difficulty: 'hard',
    question: 'What does the "A" in ACID database transactions stand for?',
    options: ['Automatic', 'Atomicity', 'Asymmetric', 'Allocated'],
    correctIndex: 1,
    explanation: 'Atomicity ensures a transaction either completes all of its steps or rolls back completely as one unit.',
  },
];

export function shuffleArray<T>(items: T[], randomFn: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(randomFn() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createMemoryDeck(
  difficulty: GameDifficulty,
  randomFn: () => number = Math.random,
): MemoryCardItem[] {
  const config = MEMORY_DIFFICULTY_CONFIGS[difficulty];
  const chosenSymbols = MEMORY_SYMBOLS.slice(0, config.pairs);
  const pairs: MemoryCardItem[] = [];
  for (const sym of chosenSymbols) {
    pairs.push(
      {
        uid: `${sym.pairId}-a`,
        pairId: sym.pairId,
        symbol: sym.symbol,
        label: sym.label,
        accent: sym.accent,
        bgClass: sym.bgClass,
        borderClass: sym.borderClass,
        isFlipped: false,
        isMatched: false,
        seenBefore: false,
      },
      {
        uid: `${sym.pairId}-b`,
        pairId: sym.pairId,
        symbol: sym.symbol,
        label: sym.label,
        accent: sym.accent,
        bgClass: sym.bgClass,
        borderClass: sym.borderClass,
        isFlipped: false,
        isMatched: false,
        seenBefore: false,
      },
    );
  }
  return shuffleArray(pairs, randomFn);
}

export function calculateMemoryMatchScore(params: {
  difficulty: GameDifficulty;
  streak: number;
  companionMode: CompanionMode;
  movesSoFar: number;
}): number {
  const config = MEMORY_DIFFICULTY_CONFIGS[params.difficulty];
  const streakBonus = Math.max(0, params.streak - 1) * 40;
  const efficiencyBonus = params.movesSoFar <= config.parMoves ? 30 : 10;
  const raw = config.baseMatchPoints + streakBonus + efficiencyBonus;
  return params.companionMode === 'challenge' ? Math.round(raw * 1.25) : raw;
}

export function calculateMemoryVictoryBonus(params: {
  difficulty: GameDifficulty;
  moves: number;
  seconds: number;
  companionMode: CompanionMode;
}): { bonus: number; stars: 1 | 2 | 3 } {
  const config = MEMORY_DIFFICULTY_CONFIGS[params.difficulty];
  const moveBonus = Math.max(0, (config.parMoves * 2 - params.moves) * 20);
  const timeBonus = Math.max(0, (config.parSeconds * 2 - params.seconds) * 3);
  const rawBonus = moveBonus + timeBonus;
  const bonus = params.companionMode === 'challenge' ? Math.round(rawBonus * 1.25) : rawBonus;

  let stars: 1 | 2 | 3 = 1;
  if (params.moves <= Math.ceil(config.parMoves * 1.35)) {
    stars = 3;
  } else if (params.moves <= Math.ceil(config.parMoves * 1.85)) {
    stars = 2;
  }
  return { bonus, stars };
}

export function findHintPair(cards: MemoryCardItem[]): [string, string] | null {
  const unmatched = cards.filter((c) => !c.isMatched);
  if (unmatched.length < 2) return null;

  const grouped = new Map<string, MemoryCardItem[]>();
  for (const card of unmatched) {
    const list = grouped.get(card.pairId) || [];
    list.push(card);
    grouped.set(card.pairId, list);
  }

  // Prefer a pair where at least one card is currently flipped or already seen
  let bestPair: MemoryCardItem[] | null = null;
  for (const list of grouped.values()) {
    if (list.length < 2) continue;
    if (list.some((c) => c.isFlipped)) {
      bestPair = list;
      break;
    }
    if (!bestPair && list.some((c) => c.seenBefore)) {
      bestPair = list;
    }
  }
  if (!bestPair) {
    for (const list of grouped.values()) {
      if (list.length >= 2) {
        bestPair = list;
        break;
      }
    }
  }
  return bestPair ? [bestPair[0].uid, bestPair[1].uid] : null;
}

export function buildQuizRound(
  category: QuizCategoryFilter,
  difficulty: GameDifficulty,
  count: number,
  randomFn: () => number = Math.random,
): QuizQuestion[] {
  const exactPool = QUIZ_QUESTIONS.filter(
    (q) => q.difficulty === difficulty && (category === 'All' || q.category === category),
  );

  let pool = shuffleArray(exactPool, randomFn);

  // If a single category has fewer questions at this exact difficulty than requested,
  // top up cleanly with other difficulties from the same category so rounds never break.
  if (pool.length < count && category !== 'All') {
    const sameCategoryOthers = shuffleArray(
      QUIZ_QUESTIONS.filter((q) => q.category === category && q.difficulty !== difficulty),
      randomFn,
    );
    pool = [...pool, ...sameCategoryOthers];
  }

  if (pool.length < count) {
    const remainingIds = new Set(pool.map((q) => q.id));
    const extras = shuffleArray(
      QUIZ_QUESTIONS.filter((q) => !remainingIds.has(q.id)),
      randomFn,
    );
    pool = [...pool, ...extras];
  }

  return pool.slice(0, Math.min(count, pool.length)).map((q) => {
    const indexed = q.options.map((text, idx) => ({
      text,
      isCorrect: idx === q.correctIndex,
    }));
    const shuffledOptions = shuffleArray(indexed, randomFn);
    const newCorrectIndex = shuffledOptions.findIndex((o) => o.isCorrect) as 0 | 1 | 2 | 3;
    return {
      ...q,
      options: shuffledOptions.map((o) => o.text) as [string, string, string, string],
      correctIndex: newCorrectIndex,
    };
  });
}

export function getQuizPerformanceFeedback(params: {
  accuracy: number;
  maxStreak: number;
  difficulty: GameDifficulty;
  companionMode: CompanionMode;
}): { title: string; message: string; expression: GameExpressionCue } {
  const { accuracy, maxStreak, difficulty, companionMode } = params;
  if (accuracy >= 90) {
    return {
      title: companionMode === 'challenge' ? 'Arena Champion!' : 'Incredible Work!',
      message:
        companionMode === 'challenge'
          ? `Whoa! ${accuracy}% on ${difficulty} with a ${maxStreak} streak! You beat my best circuits!`
          : `Amazing job! You scored ${accuracy}% on ${difficulty}! Your brain is shining bright today!`,
      expression: 'celebrating',
    };
  }
  if (accuracy >= 70) {
    return {
      title: 'Great Victory!',
      message:
        companionMode === 'challenge'
          ? `Strong match! ${accuracy}% accuracy — ready for a harder rematch?`
          : `Awesome playing! You hit ${accuracy}% accuracy and a best streak of ${maxStreak}!`,
      expression: 'happy',
    };
  }
  if (accuracy >= 45) {
    return {
      title: 'Solid Effort!',
      message:
        companionMode === 'challenge'
          ? `Not bad at ${accuracy}%! One more round and you might catch up to me.`
          : `Nice try! You got ${accuracy}% right and learned some cool facts along the way.`,
      expression: 'happy',
    };
  }
  return {
    title: 'Warm-Up Complete',
    message:
      companionMode === 'challenge'
        ? `Tough round at ${accuracy}%, challenger! Review those explanations and run it back.`
        : `No worries at all! Every round helps us learn more. Want to try another set together?`,
    expression: 'surprised',
  };
}

export function formatArenaTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function getCompanionReactionLine(
  event:
    | 'memory_start'
    | 'memory_match'
    | 'memory_streak'
    | 'memory_miss'
    | 'memory_hint'
    | 'memory_win'
    | 'quiz_start'
    | 'quiz_correct'
    | 'quiz_streak'
    | 'quiz_wrong'
    | 'quiz_timeout',
  mode: CompanionMode,
): string {
  const buddy: Record<typeof event, string> = {
    memory_start: 'Let’s find all the matching pairs together! Tap any two cards to start.',
    memory_match: 'Nice match! Your memory is sharp!',
    memory_streak: 'Double sparkle! You’re on a winning streak!',
    memory_miss: 'Close one! Remember where those cards are hiding.',
    memory_hint: 'Psst! Look at the two glowing cards!',
    memory_win: 'Woohoo! You matched every single pair! High five!',
    quiz_start: 'Let’s play AI Quiz Battle! Pick the answer you feel best about.',
    quiz_correct: 'Awesome, you nailed it!',
    quiz_streak: 'Unstoppable streak! You’re crushing this quiz!',
    quiz_wrong: 'Almost! Here’s a quick explanation to remember it.',
    quiz_timeout: 'Time’s up, no stress! Let’s check the right answer.',
  };
  const challenge: Record<typeof event, string> = {
    memory_start: 'Challenge accepted! Try to clear the board under par moves!',
    memory_match: 'Clean match! Keep that pace up!',
    memory_streak: 'Whoa, serious combo! My sensors are impressed!',
    memory_miss: 'Missed! Don’t blink — beat the clock!',
    memory_hint: 'Hint used! Minus a few style points — go grab the match!',
    memory_win: 'Victory! You crushed the MAX Arena challenge!',
    quiz_start: 'Challenge Mode active! Beat the timer and build a massive streak!',
    quiz_correct: 'Boom! Points on the board!',
    quiz_streak: 'Incredible streak! Are you secretly a supercomputer?',
    quiz_wrong: 'Ooh, gotcha on that one! Check the explanation and strike back!',
    quiz_timeout: 'Clock hit zero! Fast fingers on the next one!',
  };
  return mode === 'challenge' ? challenge[event] : buddy[event];
}

export function createDefaultGameArenaStats(): GameArenaStats {
  return {
    totalGamesPlayed: 0,
    memoryWins: 0,
    quizRoundsCompleted: 0,
    totalQuestionsAnswered: 0,
    totalCorrectAnswers: 0,
    allTimeBestStreak: 0,
    memoryBestByDifficulty: {},
    quizBestByDifficulty: {},
    soundEnabled: true,
    voiceEnabled: true,
    preferredCompanionMode: 'buddy',
    lastUpdatedAt: 0,
  };
}

export function loadGameArenaStats(): GameArenaStats {
  const defaults = createDefaultGameArenaStats();
  if (typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }
  try {
    const raw = window.localStorage.getItem(GAME_ARENA_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameArenaStats>;
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      ...defaults,
      ...parsed,
      memoryBestByDifficulty:
        parsed.memoryBestByDifficulty && typeof parsed.memoryBestByDifficulty === 'object'
          ? parsed.memoryBestByDifficulty
          : {},
      quizBestByDifficulty:
        parsed.quizBestByDifficulty && typeof parsed.quizBestByDifficulty === 'object'
          ? parsed.quizBestByDifficulty
          : {},
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      voiceEnabled: typeof parsed.voiceEnabled === 'boolean' ? parsed.voiceEnabled : true,
      preferredCompanionMode:
        parsed.preferredCompanionMode === 'challenge' ? 'challenge' : 'buddy',
    };
  } catch {
    return defaults;
  }
}

export function saveGameArenaStats(stats: GameArenaStats): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(GAME_ARENA_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function recordMemoryWin(
  stats: GameArenaStats,
  result: { difficulty: GameDifficulty; score: number; moves: number; seconds: number; maxStreak: number },
): { stats: GameArenaStats; isNewBest: boolean } {
  const existing = stats.memoryBestByDifficulty[result.difficulty];
  const isNewBest = !existing || result.score > existing.bestScore;
  const nextRecord = {
    bestScore: existing ? Math.max(existing.bestScore, result.score) : result.score,
    bestMoves: existing ? Math.min(existing.bestMoves, result.moves) : result.moves,
    bestSeconds: existing ? Math.min(existing.bestSeconds, result.seconds) : result.seconds,
    wins: (existing?.wins || 0) + 1,
  };
  const updated: GameArenaStats = {
    ...stats,
    totalGamesPlayed: stats.totalGamesPlayed + 1,
    memoryWins: stats.memoryWins + 1,
    allTimeBestStreak: Math.max(stats.allTimeBestStreak, result.maxStreak),
    memoryBestByDifficulty: {
      ...stats.memoryBestByDifficulty,
      [result.difficulty]: nextRecord,
    },
    lastUpdatedAt: Date.now(),
  };
  return { stats: updated, isNewBest };
}

export function recordQuizCompletion(
  stats: GameArenaStats,
  result: {
    difficulty: GameDifficulty;
    score: number;
    correct: number;
    total: number;
    maxStreak: number;
  },
): { stats: GameArenaStats; isNewBest: boolean } {
  const accuracy = result.total > 0 ? Math.round((result.correct / result.total) * 100) : 0;
  const existing = stats.quizBestByDifficulty[result.difficulty];
  const isNewBest = !existing || result.score > existing.bestScore;
  const nextRecord = {
    bestScore: existing ? Math.max(existing.bestScore, result.score) : result.score,
    bestAccuracy: existing ? Math.max(existing.bestAccuracy, accuracy) : accuracy,
    bestStreak: existing ? Math.max(existing.bestStreak, result.maxStreak) : result.maxStreak,
    played: (existing?.played || 0) + 1,
  };
  const updated: GameArenaStats = {
    ...stats,
    totalGamesPlayed: stats.totalGamesPlayed + 1,
    quizRoundsCompleted: stats.quizRoundsCompleted + 1,
    totalQuestionsAnswered: stats.totalQuestionsAnswered + result.total,
    totalCorrectAnswers: stats.totalCorrectAnswers + result.correct,
    allTimeBestStreak: Math.max(stats.allTimeBestStreak, result.maxStreak),
    quizBestByDifficulty: {
      ...stats.quizBestByDifficulty,
      [result.difficulty]: nextRecord,
    },
    lastUpdatedAt: Date.now(),
  };
  return { stats: updated, isNewBest };
}

export function resetGameArenaStats(current: GameArenaStats): GameArenaStats {
  return {
    ...createDefaultGameArenaStats(),
    soundEnabled: current.soundEnabled,
    voiceEnabled: current.voiceEnabled,
    preferredCompanionMode: current.preferredCompanionMode,
  };
}
