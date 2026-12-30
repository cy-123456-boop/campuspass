package com.campuspass.order.dto;

import jakarta.validation.constraints.NotNull;

public record CreateOrderRequest(
        @NotNull(message = "不能为空")
        Long ticketTypeId
) {
}
