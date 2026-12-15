import streamDeck from "@elgato/streamdeck";
import { ChangeConfig } from "./actions/change-config";
import { Volume } from "./actions/volume";
import { Status } from "./actions/status";

streamDeck.actions.registerAction(new ChangeConfig());
streamDeck.actions.registerAction(new Volume());
streamDeck.actions.registerAction(new Status());
streamDeck.connect();
