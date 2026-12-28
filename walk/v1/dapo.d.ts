// DAPO locked contract, usable as CommonJS and a classic browser script.
export as namespace DAPOShared
export interface Version {
  readonly schemaVersion: "1.0.0"
  readonly revision: "bde962132fb4"
  readonly graphRevision: "27ce6fa10593"
  readonly reviewed: "2026-12-27"
}
export type PlaceId = "H1" | "H2" | "H2A" | "H3" | "H3A" | "H4-b7" | "H4-b8" | "H5" | "H6" | "H7" | "H8" | "H9" | "H10" | "H10A" | "H11" | "H11A" | "H12" | "H15" | "H15A" | "H16" | "H21" | "H22" | "H23A" | "door-2454" | "door-2456" | "door-2458" | "H24" | "door-2450" | "door-2452" | "H25" | "H26" | "H27" | "H28" | "H29" | "H30" | "door-2465" | "door-2467" | "H32" | "door-2444" | "door-2446" | "door-2448" | "H33" | "H34" | "H40" | "C1" | "C1A" | "C2" | "C3" | "C3A" | "C3B" | "C3C" | "C3D" | "C4" | "C6" | "C8" | "C9" | "C10" | "C11" | "C12" | "C13" | "C14" | "N1" | "N2" | "N3" | "N4" | "U1" | "U2" | "U3" | "U4" | "S3" | "S5" | "E1" | "E2" | "E3" | "E4" | "E5" | "E5A" | "H21A" | "U11A" | "E8" | "E9" | "H31" | "H23" | "H4A" | "H4B" | "H46" | "C38" | "door-2436" | "door-2438" | "C5A" | "E13" | "H40A" | "A8" | "C39A" | "C39B" | "C39C" | "S4A" | "YS3" | "H3B" | "E10" | "C41A" | "C41B" | "door-2440" | "door-2442" | "H1A" | "H8B" | "E12" | "C29A" | "N7A" | "XKAO" | "XMAL" | "XSPORT" | "XALUM" | "XHERB" | "XUCWT" | "XNAWT" | "XLAKE" | "XMTRN" | "XMTRW" | "reader-1" | "reader-2" | "reader-3" | "reader-4" | "reader-5" | "reader-6" | "reader-8" | "reader-9" | "reader-10" | "lee-lift" | "united-road" | "erb-9f" | "shb-5f" | "bridge-eng-0" | "bridge-eng-1" | "bridge-chung-0" | "bridge-chung-1" | "bridge-shaw-0" | "bridge-shaw-1" | "bridge-lee-0" | "bridge-lee-1" | "bridge-fok-0" | "bridge-fok-1" | "bridge-kao-0" | "bridge-kao-1" | "bridge-shawScience-0" | "bridge-shawScience-1" | "bridge-tang-0" | "bridge-tang-1" | "bridge-pond-0" | "bridge-pond-1" | "bridge-hall-0" | "bridge-hall-1" | "fok-low" | "garden-path" | "pool-west" | "MALL-S" | "MALL-N"
export type LiftCode = "C38" | "C41B" | "H23A" | "H24" | "H30" | "H32" | "H40A"
export type Mode = "base" | "noLift" | "noStairs" | "corroborated"
export type EdgeId = `21B/proposed/E${string}-${string}`
export type StepId = EdgeId | `clip/${EdgeId}/${string}`
export type RouteId = `21B-${Version['revision']}-${Mode}-${string}~${string}`
export type View = 'map' | 'white' | 'aerial'
type Pair = readonly [number,number]
type Triple = readonly [number,number,number]
type Maybe = string | null
type Direction = 'in' | 'out' | 'both'
export interface Evidence {
 readonly fieldVerified: false
 readonly canClaimPassable: false
 readonly currentAccess: 'unknown'
 readonly openHours: 'unknown'
 readonly entryRights: 'unknown'
 readonly liftNow: 'unknown'
 readonly stepFree: 'unknown'
}
export interface StepEvidence extends Evidence {
 readonly label:string
 readonly support:'map'|'multi'|'XY'|'XYZ'|'id'|'shaft'|'floor'|'osm'
 readonly official:Maybe
 readonly landsID:number|null
 readonly source:string
 readonly sourceId:number|null
 readonly corrob:boolean
 readonly possibleStairs:boolean
 readonly heightAlert:boolean
 readonly unresolvedLanding:boolean
 readonly kindConflict:readonly unknown[]
 readonly stairRefs:readonly unknown[]
}
export interface Service {
 readonly id:'C11.reading-room.self-pickup'
 readonly building:'C11'
 readonly level:'G/F'
 readonly mode:'floor_plan_only'
 readonly navigation_to_door:false
 readonly field_walk:false
 readonly instant_access:'unknown'
 readonly xy:null
 readonly z:null
 readonly door_node:null
 readonly fallback:string
 readonly sources:readonly string[]
 readonly scope:string
 readonly main_closed:string
}
export interface Place extends Version {
 readonly placeId:PlaceId
 readonly sourceKey:string
 readonly name:string
 readonly code:string
 readonly kind:'building'|'door'|'bridge'|'reader'|'link'|'path'|'waypoint'
 readonly scope:'model_door'|'held'|'vicinity'|'bridge_end'|'reference_point'
 readonly anchorNodeId:Maybe
 readonly anchorXY:Pair|null
 readonly doorNodeId:Maybe
 /** Raw atlas label. A string ending in mPD is a height, never a storey. */
 readonly floor:Maybe
 readonly direction:Direction|null
 readonly reason:Maybe
 readonly evidence:Evidence
 readonly service:Service|null
}
export interface Endpoint {
 readonly nodeId:string
 readonly code:Maybe
 readonly floor:Maybe
 readonly levelLabel:Maybe
 readonly deck:Maybe
 readonly referenceMpd:number|null
 readonly ports:readonly Readonly<{role:string,direction:Direction,doorEstimated:boolean}>[]
}
export interface Point {
 readonly atlasXY:Pair
 readonly whiteXYZ:Triple
 readonly lonLat:Pair
}
export interface Step {
 readonly stepId:StepId
 readonly edgeId:EdgeId
 readonly kind:'walk'|'stairs'|'lift'|'bridge'
 readonly scope:'full'|'clipped'
 readonly interval:Pair
 readonly from:Endpoint
 readonly to:Endpoint
 readonly xyM:number
 readonly modelM:number
 readonly liftCode:LiftCode|null
 readonly points:readonly Point[]
 readonly evidence:StepEvidence
 readonly requirements:readonly string[]
 readonly aerialCandidate:boolean
 readonly fallbackReason:Maybe
}
export type Edge = Version & {readonly edgeId:EdgeId, readonly evidence:Evidence} & (
 {readonly status:'held',readonly step:null,readonly reason:string} |
 {readonly status:'compute_only',readonly step:Step,readonly reason:null})
export interface Route extends Version {
 readonly from:PlaceId
 readonly to:PlaceId
 readonly mode:Mode
 readonly routeId:RouteId
 readonly steps:readonly Step[]
 readonly orderedEdgeIds:readonly EdgeId[]
 readonly orderedStepIds:readonly StepId[]
 readonly xyM:number
 readonly modelM:number
 readonly evidence:Evidence
 readonly service:Service|null
}
export interface Restrictions {
 closedEdgeIds?:readonly EdgeId[]
 inactiveLifts?:readonly LiftCode[]
 deniedPlaceIds?:readonly PlaceId[]
}
export type Request=Partial<Version> & Restrictions & {from:PlaceId,to:PlaceId,mode?:Mode,routeId?:RouteId}
type Stop=Version & {readonly status:'blocked',readonly reason:string,readonly route:null}
type Content=Version & {readonly status:'content_only',readonly reason:string,readonly route:null}
type Computed=Version & {readonly status:'compute_only',readonly reason:null,readonly route:Route}
type Binding=Version & {readonly status:'bound',readonly reason:null,readonly placeId:PlaceId}
export type Result=Computed|Stop
export interface StoryRef {storyId:string,atlasId:string}
export interface Tour extends Version {readonly continuous:boolean,readonly canClaimPassable:false,readonly legs:readonly (Result|Content)[]}
export interface Cursor {readonly stepId:StepId,readonly metres:number,readonly requested:View,readonly actual:View}
export type Assets=Partial<Record<'map'|'white'|'webgl'|'meshIndex'|'focusTilesReady'|'segmentCovered',boolean>>
export const version:Version
export const placeIds:readonly PlaceId[]
export const edgeIds:readonly EdgeId[]
export const sourceNotes:readonly unknown[]
export function place(id:string):Place|null
export function edge(id:string):Edge|null
export function story(storyId:string,atlasId:string):Binding|Content
export function card(storyId:string,atlasId:string,conditions?:Restrictions):Result|Content
export function tour(stops:readonly StoryRef[],mode?:Mode,conditions?:Restrictions):Tour|Stop
export function resolve(request:Request):Result
export function query(request:Request,view?:View):string|null
export function bind(packet:unknown,conditions?:Restrictions):Stop|(Computed & {readonly cursor:Cursor})
export function chooseView(step:Step,requested:View,assets?:Assets):View|'text'
