package com.campuspass.activity.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

public record TicketTypeRequest(
        @NotBlank(message = "不能为空")
        @Size(max = 50, message = "长度不能超过 50")
        String name,

        @NotNull(message = "不能为空")
        @DecimalMin(value = "0.00", message = "不能小于 0")
        BigDecimal price,

        @NotNull(message = "不能为空")
        @Min(value = 0, message = "不能小于 0")
        Integer stock
) {
}
