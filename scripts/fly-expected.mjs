// What costs money on Fly, written once: the machine's size and memory and the volume's size. check-deploy.mjs holds
// fly.toml and OPERATIONS.md to these; fly-inventory.mjs holds the Fly account to them.
export const VM_SIZE = "shared-cpu-1x";
export const VM_MEMORY = "512mb";
export const VOLUME_GB = 1;
