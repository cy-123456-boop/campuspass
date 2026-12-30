package com.campuspass.activity.dto;

import java.math.BigDecimal;

public record TicketTypeView(
        Long id,
        String name,
        BigDecimal price,
        Integer stock,
        Integer remaining
) {
}
