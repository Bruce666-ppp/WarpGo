export type Language = 'zh-Hant' | 'en';
export type Names = { zh: string; en: string };
export type Vec = readonly [number, number, number];
export type DistanceType = 'geometric' | 'comoving' | 'lookback' | 'luminosity' | 'unknown';
export type ObjectType =
  | 'planet' | 'dwarf' | 'moon' | 'exoplanet' | 'star' | 'binary' | 'system'
  | 'redDwarf' | 'neutron' | 'pulsar' | 'whiteDwarf' | 'blackHole' | 'nebula'
  | 'cluster' | 'galaxy' | 'group' | 'galaxyCluster' | 'supercluster' | 'quasar' | 'other';

export interface Body {
  id: string;
  officialName: string;
  chineseName: string;
  aliases: string[];
  objectType: ObjectType;
  parentSystem: Names | null;
  galaxy: Names | null;
  distanceFromEarthLy: number | null;
  rightAscension: number | null;
  declination: number | null;
  distanceType: DistanceType;
  distanceUncertainty: number | null;
  radius: number | null;
  discoveryYear: number | null;
  habitabilityStatus: 'inhabited' | 'unknown';
  dataSource: { title: string; url: string };
  coordinateConfidence: 'snapshot' | 'catalog' | 'approximate' | 'unknown';
  isFictional: false;
  availableSpaceports: string[];
  position: Vec | null;
  redshift?: number;
  lookbackLy?: number;
  epoch?: string;
}

export interface Port {
  id: string;
  bodyId: string;
  names: Names;
  kind: 'surface' | 'orbital' | 'observatory';
  position: Vec;
  fee: number;
  traffic: number;
  rating: number;
  isFictional: true;
}

export type Service = 'economy' | 'shared' | 'express' | 'warp' | 'comfort' | 'luxury' | 'vip';
export type RouteMode = 'smart' | 'fast' | 'budget' | 'safe' | 'assistRoute';
export type Speed = 1 | 10 | 100 | 1000;
export type Quality = 'auto' | 'high' | 'low' | '2d';
export type TrafficEvent = 'normal' | 'solar' | 'asteroid' | 'queue' | 'closure' | 'unstable' |
  'gravity' | 'supernova' | 'radiation' | 'berth' | 'fuel' | 'maintenance' | 'rush' |
  'trafficSlow' | 'trafficCongestion' | 'trafficSevere' | 'corridorClosed' | 'incident';
export interface Traffic { event: TrafficEvent; gateId?: string }

export type RouteCondition = 'smooth' | 'slow' | 'congested' | 'severe' | 'closed' | 'wormhole';
export type FlightPhase = 'preflight' | 'launch' | 'orbitalInsertion' | 'orbitSpeed' | 'orbitalRaise' |
  'escapeSpeed' | 'departGravity' | 'stellarDeparture' | 'joinCorridor' | 'cruise' | 'gravityAssist' |
  'detour' | 'holdingLane' | 'jumpApproach' | 'check' | 'cleared' | 'jumping' | 'recovery' | 'refuel' |
  'approach' | 'deceleration' | 'capture' | 'docking';

export interface GravityWell {
  bodyId: string;
  center: Vec;
  gmKm3S2: number;
  orbitKmS: number;
  escapeKmS: number;
  surfaceRadiusKm: number;
}

export interface FlightMotion {
  phase: FlightPhase;
  terminal?: 'departure' | 'arrival';
  fromKmS?: number;
  toKmS?: number;
  gravity?: GravityWell;
}

export interface Zone {
  id: string;
  sourceId?: string;
  center: Vec;
  eventHorizon: number;
  gravity: number;
  accretion: number;
  radiation: number;
  radius: number;
  isFictional: true;
}

export interface Gate {
  id: string;
  from: Vec;
  to: Vec;
  spanLy: number;
  wait: number;
  transit: number;
  feeLevel: number;
  fixedFee: number;
  perLyFee: number;
  stable: number;
  congestion: number;
  open: boolean;
  minShipTier: number;
  maxShipTier: number;
  supportedServices: Service[];
  isFictional: true;
}

export interface Leg {
  id: string;
  from: Vec;
  to: Vec;
  kind: 'conventional' | 'warp' | 'wormhole' | 'transfer';
  distanceLy: number;
  spanLy: number;
  gateId?: string;
  fixedToll: number;
  tollRate: number;
  duration: number;
  waiting: number;
  energy: number;
  risk: number;
  refuel: number;
  path?: Vec[];
  motion?: FlightMotion;
  corridor?: string;
  condition?: RouteCondition;
  delayMinutes?: number;
}

export interface Fare {
  base: number;
  conventional: number;
  transport: number;
  tolls: { id: string; fixed: number; variable: number; total: number }[];
  energy: number;
  ports: number;
  extras: number;
  shipFactor: number;
  demandFactor: number;
  shipAdjustment: number;
  demandAdjustment: number;
  discount: number;
  total: number;
  local: boolean;
}

export interface Plan {
  mode: RouteMode;
  legs: Leg[];
  referenceLy: number;
  conventionalLy: number;
  wormholeLy: number;
  distanceType: 'geometric' | 'comoving';
  minutes: number;
  docking: number;
  boarding: number;
  risk: number;
  fare: Fare;
  detourLy: number;
  detourMinutes: number;
  rejected?: { from: Vec; to: Vec; zoneId: string };
  zones: Zone[];
  noWormholes?: boolean;
  coincidesWith?: RouteMode;
  avoided?: Vec[][];
  branches?: { path: Vec[]; condition: RouteCondition; corridor: string }[];
  priorityDocking?: boolean;
}

export interface Captain {
  id: string;
  name: Names;
  avatar: string;
  homeBodyId: string;
  experience: number;
  rating: number;
  trips: number;
}

export interface Ship {
  id: string;
  brand: Names;
  model: string;
  registration: string;
  plate: 'blue' | 'green' | 'yellow' | 'black' | 'white';
  color: Names;
  year: number;
  service: Service;
  capacity: number;
  propulsion: 'impulse' | 'warp' | 'hybrid';
  energy: number;
  tier: number;
  position: Vec;
  status: 'available' | 'busy' | 'maintenance';
}

export interface Match {
  captain: Captain;
  ship: Ship;
  distanceLy: number;
  eta: number;
  searchLy: number;
  rounds: number;
}

export type Status = 'scheduled' | 'matching' | 'approaching' | 'boarding' | 'traveling' |
  'paused' | 'arrived' | 'paid' | 'completed' | 'cancelled';
export type TripNotice = 'replanned' | 'platformFee' | 'noSafeRoute' | 'riskAvoided' | TrafficEvent;
export interface Trip {
  id: string;
  from: Port;
  to: Port;
  service: Service;
  passengers: number;
  plan: Plan;
  quote: Plan;
  status: Status;
  pausedFrom?: 'matching' | 'approaching' | 'boarding' | 'traveling';
  createdAt: number;
  stageAt: number;
  scheduledAt?: number;
  arrivedAt?: number;
  paidAt?: number;
  match: Match | null;
  speed: Speed;
  minute: number;
  prefix: Leg[];
  elapsed: number;
  notices: TripNotice[];
  rerouteDeltaMinutes?: number;
  rating?: number;
  arrivalMinutes?: number;
  cancelReason?: 'user' | 'unavailable';
  couponUsed: boolean;
}

export interface Transaction {
  id: string;
  type: 'grant' | 'topup' | 'payment' | 'refund';
  cents: number;
  at: number;
  tripId?: string;
}
export interface Favorite { id: string; bodyId: string; portId?: string; name?: string; category?: 'home' | 'work' | 'custom' }
