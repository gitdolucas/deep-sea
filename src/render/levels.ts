import map00SandboxAll from "../../data/maps/map-00-sandbox-all.json" with {
  type: "json",
};
import map01Tutorial from "../../data/maps/map-01-tutorial.json" with {
  type: "json",
};
import map02ReefRun from "../../data/maps/map-02-reef-run.json" with {
  type: "json",
};
import map03TwinReef from "../../data/maps/map-03-twin-reef.json" with {
  type: "json",
};
import map04SiegeMeridian from "../../data/maps/map-04-siege-meridian.json" with {
  type: "json",
};
import map05NullDepths from "../../data/maps/map-05-null-depths.json" with {
  type: "json",
};
import map06RadialHub from "../../data/maps/map-06-radial-hub.json" with {
  type: "json",
};
import map07SymmetricCircuit from "../../data/maps/map-07-symmetric-circuit.json" with {
  type: "json",
};
import map08QuadMouth from "../../data/maps/map-08-quad-mouth.json" with {
  type: "json",
};
import map09RazorRelay from "../../data/maps/map-09-razor-relay.json" with {
  type: "json",
};
import map10ViceGrip from "../../data/maps/map-10-vice-grip.json" with {
  type: "json",
};
import map11MurkDelta from "../../data/maps/map-11-murk-delta.json" with {
  type: "json",
};
import map12DoubleHelix from "../../data/maps/map-12-double-helix.json" with {
  type: "json",
};
import map13ShortFuse from "../../data/maps/map-13-short-fuse.json" with {
  type: "json",
};
import map14SiegeSpine from "../../data/maps/map-14-siege-spine.json" with {
  type: "json",
};
import map15BraidedMeridian from "../../data/maps/map-15-braided-meridian.json" with {
  type: "json",
};
import map16GrandSiege from "../../data/maps/map-16-grand-siege.json" with {
  type: "json",
};
import map17LastTide from "../../data/maps/map-17-last-tide.json" with {
  type: "json",
};
import type { MapDocument } from "../game/map-types.js";

export type LevelEntry = {
  id: string;
  name: string;
  document: MapDocument;
};

/** Playable maps, order = main menu order */
export const LEVELS: readonly LevelEntry[] = [
  // {
  //   id: map00SandboxAll.id,
  //   name: map00SandboxAll.name,
  //   document: map00SandboxAll as unknown as MapDocument,
  // },
  {
    id: map01Tutorial.id,
    name: map01Tutorial.name,
    document: map01Tutorial as unknown as MapDocument,
  },
  {
    id: map02ReefRun.id,
    name: map02ReefRun.name,
    document: map02ReefRun as unknown as MapDocument,
  },
  {
    id: map03TwinReef.id,
    name: map03TwinReef.name,
    document: map03TwinReef as unknown as MapDocument,
  },
  {
    id: map04SiegeMeridian.id,
    name: map04SiegeMeridian.name,
    document: map04SiegeMeridian as unknown as MapDocument,
  },
  {
    id: map05NullDepths.id,
    name: map05NullDepths.name,
    document: map05NullDepths as unknown as MapDocument,
  },
  {
    id: map06RadialHub.id,
    name: map06RadialHub.name,
    document: map06RadialHub as unknown as MapDocument,
  },
  {
    id: map07SymmetricCircuit.id,
    name: map07SymmetricCircuit.name,
    document: map07SymmetricCircuit as unknown as MapDocument,
  },
  {
    id: map08QuadMouth.id,
    name: map08QuadMouth.name,
    document: map08QuadMouth as unknown as MapDocument,
  },
  {
    id: map09RazorRelay.id,
    name: map09RazorRelay.name,
    document: map09RazorRelay as unknown as MapDocument,
  },
  {
    id: map10ViceGrip.id,
    name: map10ViceGrip.name,
    document: map10ViceGrip as unknown as MapDocument,
  },
  {
    id: map11MurkDelta.id,
    name: map11MurkDelta.name,
    document: map11MurkDelta as unknown as MapDocument,
  },
  {
    id: map12DoubleHelix.id,
    name: map12DoubleHelix.name,
    document: map12DoubleHelix as unknown as MapDocument,
  },
  {
    id: map13ShortFuse.id,
    name: map13ShortFuse.name,
    document: map13ShortFuse as unknown as MapDocument,
  },
  {
    id: map14SiegeSpine.id,
    name: map14SiegeSpine.name,
    document: map14SiegeSpine as unknown as MapDocument,
  },
  {
    id: map15BraidedMeridian.id,
    name: map15BraidedMeridian.name,
    document: map15BraidedMeridian as unknown as MapDocument,
  },
  {
    id: map16GrandSiege.id,
    name: map16GrandSiege.name,
    document: map16GrandSiege as unknown as MapDocument,
  },
  {
    id: map17LastTide.id,
    name: map17LastTide.name,
    document: map17LastTide as unknown as MapDocument,
  },
];
