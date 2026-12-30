package com.campuspass.activity.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.List;

public record ActivityCreateRequest(
        @NotBlank(message = "不能为空")
        @Size(max = 100, message = "长度不能超过 100")
        String title,

        @Size(max = 2000, message = "长度不能超过 2000")
        String description,

        @NotBlank(message = "不能为空")
        @Size(max = 200, message = "长度不能超过 200")
        String location,

        @NotNull(message = "不能为空")
        LocalDateTime startTime,

        @NotNull(message = "不能为空")
        LocalDateTime endTime,

        @NotEmpty(message = "至少需要一个票种")
        @Valid
        List<TicketTypeRequest> ticketTypes
) {
}
