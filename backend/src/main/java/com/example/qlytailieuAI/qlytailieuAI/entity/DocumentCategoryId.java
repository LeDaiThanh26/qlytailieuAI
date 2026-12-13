package com.example.qlytailieuAI.qlytailieuAI.entity;

import java.io.Serializable;
import lombok.*;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode
public class DocumentCategoryId implements Serializable {
    Document document;
    Category category;
}
