//! Trading fees and their split between the vault and the protocol.
use fx_math::Round;

use crate::errors::Error;
use crate::math::{bps, sub};

/// Split a collected trading fee into (vault part, protocol part). The protocol part rounds down.
pub fn split(fee: i128, protocol_fee_bps: u32) -> Result<(i128, i128), Error> {
    let protocol = bps(fee, protocol_fee_bps, Round::Down)?;
    Ok((sub(fee, protocol)?, protocol))
}
